import { pathToFileURL } from 'node:url'
import { createShipyardClient, ShipyardError } from '../dist/index.js'

/** Explicit origin and blockchain are mandatory; this command cannot sign. */
export async function runNetworkRead(args, write = value => process.stdout.write(`${value}\n`)) {
  if (args.length < 2 || args.length > 3) {
    throw new ShipyardError('INPUT', 'Usage: network-read <service-origin> <genlayer-testnet|genlayer-mainnet> [public-address]')
  }
  const [baseUrl, blockchain, account] = args
  const client = createShipyardClient({ baseUrl })
  const observation = await client.readBlockchain(blockchain, account)
  write(JSON.stringify(observation, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runNetworkRead(process.argv.slice(2)).catch(error => {
    const code = error instanceof ShipyardError ? error.code : 'UNEXPECTED'
    // Do not print remote errors, input URLs, addresses or credentials on failure.
    process.stderr.write(`Shipyard read failed (${code}).\n`)
    process.exitCode = 1
  })
}
