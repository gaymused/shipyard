import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const npmCli = process.env.npm_execpath
if (!npmCli) throw new Error('Run through npm run verify:artifact so the npm CLI path is explicit.')
const temporary = mkdtempSync(join(tmpdir(), 'shipyard-sdk-artifact-'))
const npm = (args, cwd) => execFileSync(process.execPath, [npmCli, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
execFileSync(process.execPath, [join(root, '../../node_modules/typescript/bin/tsc'), '-p', join(root, 'tsconfig.json')], { stdio: 'pipe' })
const packed = JSON.parse(npm(['pack', '--offline', '--ignore-scripts', '--json', '--pack-destination', temporary], root))[0]
const files = packed.files.map(file => file.path).sort()
assert.deepEqual(files, ['LICENSE', 'README.md', 'dist/index.d.ts', 'dist/index.js', 'examples/network-read.mjs', 'package.json'])
const packageInfo = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
assert.equal(packageInfo.private, true)
const localApi = process.argv[2]
if (localApi) {
  const origin = new URL(localApi)
  assert.ok(origin.protocol === 'http:' && origin.hostname === 'localhost' && origin.port &&
    !origin.username && !origin.password && origin.pathname === '/' && !origin.search && !origin.hash,
  'Use the explicitly selected local qualification preview.')
}
writeFileSync(join(temporary, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
npm(['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', join(temporary, packed.filename)], temporary)
writeFileSync(join(temporary, 'consumer.mjs'), `
import assert from 'node:assert/strict';
import { createShipyardClient } from 'shipyard-sdk-local';
const client = createShipyardClient({baseUrl:'https://service.example', fetch: async () => {
  const now = Date.now();
  return new Response(JSON.stringify({blockchainId:'genlayer-testnet',chainId:4221,blockNumber:'1',blockHash:'0x'+'a'.repeat(64),checkedAt:new Date(now).toISOString(),expiresAt:new Date(now+30000).toISOString(),status:'observed',genesisProvenance:'official-and-observed',independentlyVerified:false,executionEnabled:false,nativeCurrency:{name:'GEN',symbol:'GEN',decimals:18}}));
}});
assert.equal((await client.readBlockchain('genlayer-testnet')).chainId,4221);
assert.deepEqual(Object.keys(client).sort(),['bridge','crossChain','faucet','guardian','interoperability','networks','products','readBlockchain','settlement']);
const catalogClient = createShipyardClient({baseUrl:'https://service.example',fetch:async()=>Response.json({schemaVersion:1,executionEnabled:false,faucets:[],routes:[],capabilities:{faucetDirectory:'implemented',managedClaims:'unavailable',bridgeExecution:'unavailable',crossChainExecution:'unavailable',interoperabilityExecution:'unavailable',guardianExecution:'unavailable'}})});
for(const module of ['faucet','guardian','bridge','crossChain','interoperability','settlement']) {
  assert.equal((await catalogClient[module].status()).executionEnabled,false);
  assert.equal((await catalogClient[module].status()).availability,'unavailable');
  assert.equal(catalogClient[module].execute,undefined);
}
assert.deepEqual(await catalogClient.faucet.directory(),[]);
`)
execFileSync(process.execPath, [join(temporary, 'consumer.mjs')], { cwd: temporary, stdio: 'pipe' })

if (localApi) {
  writeFileSync(join(temporary, 'local-api.mjs'), `
import assert from 'node:assert/strict';
import { createShipyardClient } from 'shipyard-sdk-local';
const client = createShipyardClient({ baseUrl: process.argv[2] });
const [networks, products] = await Promise.all([client.networks(), client.products()]);
const shared = networks.catalog.deployments.filter(item => ['testnet-clarke', 'testnet-bradbury'].includes(item.id));
assert.equal(shared.length, 2);
assert.ok(shared.every(item => item.chainId === 4221 && item.executionEnabled === false));
assert.notEqual(shared[0].deploymentId, shared[1].deploymentId);
assert.equal(products.executionEnabled, false);
assert.deepEqual(products.routes, []);
assert.ok((await client.faucet.directory()).some(item => item.mode === 'external' && item.enabled));
for (const name of ['faucet', 'guardian', 'bridge', 'crossChain', 'interoperability', 'settlement']) {
  assert.equal((await client[name].status()).availability, 'unavailable');
}
// The isolated preview intentionally lacks durable RPC quota configuration.
// A naked local API must deny before making a provider request.
for (const chain of ['genlayer-testnet', 'genlayer-mainnet']) {
  await assert.rejects(client.readBlockchain(chain), { code: 'HTTP', status: 503 });
}
`)
  execFileSync(process.execPath, [join(temporary, 'local-api.mjs'), localApi], { cwd: temporary, stdio: 'pipe' })
}

const requests = []
const server = createServer((request, response) => {
  const now = Date.now()
  requests.push({ method: request.method, path: request.url, cookie: request.headers.cookie })
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify({ blockchainId: 'genlayer-testnet', chainId: 4221,
    blockNumber: '12345678901234567890', blockHash: `0x${'b'.repeat(64)}`,
    checkedAt: new Date(now).toISOString(), expiresAt: new Date(now + 30_000).toISOString(),
    status: 'observed', genesisProvenance: 'official-and-observed', independentlyVerified: false,
    executionEnabled: false, nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 } }))
})
await new Promise(resolveListening => server.listen(0, '127.0.0.1', resolveListening))
const port = server.address().port
const cli = join(temporary, 'node_modules/shipyard-sdk-local/examples/network-read.mjs')
const run = args => new Promise((resolveRun, reject) => {
  const processChild = spawn(process.execPath, [cli, ...args], { cwd: temporary, stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = '', stderr = ''
  processChild.stdout.on('data', data => { stdout += data })
  processChild.stderr.on('data', data => { stderr += data })
  processChild.on('error', reject)
  processChild.on('close', code => resolveRun({ code, stdout, stderr }))
})
try {
  const positive = await run([`http://127.0.0.1:${port}`, 'genlayer-testnet'])
  assert.equal(positive.code, 0)
  assert.equal(JSON.parse(positive.stdout).blockNumber, '12345678901234567890')
  assert.deepEqual(requests, [{ method: 'GET', path: '/api/networks/read?blockchain=genlayer-testnet', cookie: undefined }])
  for (const args of [[], ['https://user:secret@service.example', 'genlayer-testnet'], [`http://127.0.0.1:${port}`, 'automatic']]) {
    const negative = await run(args)
    assert.equal(negative.code, 1)
    assert.equal(negative.stdout, '')
    assert.match(negative.stderr, /^Shipyard read failed \((INPUT|CONFIGURATION)\)\.\n$/)
  }
  assert.equal(requests.length, 1)
} finally { await new Promise(resolveClosed => server.close(resolveClosed)) }
console.log(JSON.stringify({ package: packageInfo.name, version: packageInfo.version, files,
  artifactSha256: createHash('sha256').update(readFileSync(join(temporary, packed.filename))).digest('hex'),
  isolatedImport: 'passed', cliLoopback: 'passed', invalidInput: 'passed',
  localApi: localApi ? 'Catalogs, module availability and durable quota denial passed' : 'not requested',
  scope: 'Offline tarball, synthetic successful CLI read and optional isolated app API checks. No live RPC, signing or publication.' }, null, 2))
// Keep the isolated artifact for inspection; it contains only public package files.
