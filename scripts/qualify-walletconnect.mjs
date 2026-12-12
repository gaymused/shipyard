/** Exercise the actual remote connector with an isolated WalletKit test peer.
 * This tests WalletConnect transport and UI, not a physical mobile wallet vendor.
 * No on-chain submission is permitted by this peer.
 */
import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} })
const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim()
if (!projectId) throw new Error('The configured WalletConnect project is required.')
const root = resolve('.qualification/vendor-wallet')
const require = createRequire(join(root, 'package.json'))
const { chromium, expect } = require('@playwright/test')
const { WalletKit } = require('@reown/walletkit')
const { Core } = require('@walletconnect/core')
const { buildApprovedNamespaces, getSdkError } = require('@walletconnect/utils')
const base = process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3012'
if (
  !['localhost', '127.0.0.1'].includes(new URL(base).hostname) &&
  !(
    process.env.SHIPYARD_PUBLIC_PREVIEW === '1' &&
    new URL(base).protocol === 'https:' &&
    new URL(base).hostname.endsWith('.trycloudflare.com')
  )
)
  throw new Error('Use the owned local preview.')
const out = resolve(
  process.env.SHIPYARD_WALLETCONNECT_OUTPUT ?? '.qualification/walletconnect-peer'
)
await mkdir(out, { recursive: true })
const address = JSON.parse(
  await readFile('.qualification/studionet-arbiter-account.json', 'utf8')
).address
const report = {
  complete: false,
  preview: base,
  checks: [],
  sendsRejected: 0,
  scope:
    'Real WalletConnect relay and WalletKit test peer, narrow UI and reload; no physical mobile vendor, signature or broadcast.'
}
const save = () => writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2))
await save()
let browser, core, peer, pairingUri, page
const deadline = (promise, ms, message) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
try {
  core = new Core({
    projectId,
    logger: 'fatal',
    customStoragePrefix: `shipyard-qualification-${Date.now()}`,
    storageOptions: { database: join(out, 'peer-storage.db') }
  })
  peer = await deadline(
    WalletKit.init({
      core,
      metadata: {
        name: 'Shipyard Qualification Wallet',
        description: 'Isolated connector acceptance peer',
        url: base,
        icons: []
      }
    }),
    90_000,
    'The configured relay peer did not initialize.'
  )
  let approve, rejectApproval
  const approved = new Promise((resolve, reject) => {
    approve = resolve
    rejectApproval = reject
  })
  peer.on('session_proposal', async ({ id, params, verifyContext }) => {
    try {
      const verified = verifyContext?.verified
      report.domainVerification = {
        requestedSite: params.proposer?.metadata?.url,
        verificationOrigin: verified?.origin,
        validation: verified?.validation,
        isScam: verified?.isScam
      }
      await save()
      const chains = ['eip155:61999', 'eip155:61997', 'eip155:61127', 'eip155:4221']
      const namespaces = buildApprovedNamespaces({
        proposal: params,
        supportedNamespaces: {
          eip155: {
            chains,
            methods: [
              'eth_sendTransaction',
              'personal_sign',
              'eth_signTypedData',
              'eth_signTypedData_v4',
              'wallet_switchEthereumChain',
              'wallet_addEthereumChain'
            ],
            events: ['accountsChanged', 'chainChanged'],
            accounts: chains.map((chain) => `${chain}:${address}`)
          }
        }
      })
      approve(await peer.approveSession({ id, namespaces }))
    } catch (error) {
      rejectApproval(error)
    }
  })
  peer.on('session_request', async ({ id, topic }) => {
    report.sendsRejected++
    await peer.respondSessionRequest({
      topic,
      response: {
        id,
        jsonrpc: '2.0',
        error: { code: 4001, message: 'The qualification peer cannot sign or submit transactions.' }
      }
    })
    await save()
  })
  browser = await chromium.launch({ headless: true, channel: 'chrome' })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write']
  })
  page = await context.newPage()
  report.httpFailures = []
  report.requestFailures = []
  report.requestHosts = []
  report.socketHosts = []
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname
    if (!report.requestHosts.includes(host)) report.requestHosts.push(host)
  })
  page.on('websocket', (socket) => {
    const host = new URL(socket.url()).hostname
    if (!report.socketHosts.includes(host)) report.socketHosts.push(host)
  })
  report.pageErrors = []
  report.hydrationDiagnostics = []
  report.connectionDiagnostics = []
  page.on('console', (message) => {
    if (['error', 'warning', 'warn'].includes(message.type()))
      report.connectionDiagnostics.push(
        message
          .text()
          .replace(/wc:[^\s"']+/g, '[redacted pairing URI]')
          .replace(/(projectId|auth|symKey|token)=[^&\s"']+/gi, '$1=[redacted]')
          .replace(/0x[0-9a-f]{64,}/gi, '[redacted identifier]')
          .slice(0, 1800)
      )
    if (message.type() !== 'error' || !/hydrat|server rendered|didn't match/i.test(message.text()))
      return
    const diagnostic = message
      .text()
      .split('\n')
      .filter(
        (line) =>
          (/^\s*[+-]\s*\S/.test(line) || /hydrat|server rendered|didn't match/i.test(line)) &&
          !/cookie|initialState|pairing|symKey|token/i.test(line)
      )
      .join('\n')
      .replace(/0x[0-9a-f]{64,}/gi, '[redacted identifier]')
      .slice(0, 3000)
    report.hydrationDiagnostics.push(diagnostic)
  })
  page.on('pageerror', (error) => {
    report.pageErrors.push(
      error.message
        .replace(/wc:[^\s"']+/g, '[redacted pairing URI]')
        .replace(/(projectId|auth|symKey|token)=[^&\s"']+/gi, '$1=[redacted]')
        .slice(0, 2000)
    )
  })
  page.on('response', (response) => {
    if (response.status() >= 400)
      report.httpFailures.push({
        host: new URL(response.url()).hostname,
        status: response.status()
      })
  })
  page.on('requestfailed', (request) =>
    report.requestFailures.push({
      host: new URL(request.url()).hostname,
      reason: request.failure()?.errorText
    })
  )
  page.setDefaultTimeout(60_000)
  await page.goto(base + '/dashboard', { waitUntil: 'domcontentloaded', timeout: 120_000 })
  await page.waitForFunction(
    () => document.querySelector('select[aria-label="Appearance"]')?.disabled === false,
    { timeout: 120_000 }
  )
  await page.getByRole('button', { name: 'Connect wallet', exact: true }).click()
  await page.locator('w3m-modal').waitFor()
  await page.getByText('WalletConnect', { exact: true }).first().click()
  const qr = page.locator('wui-qr-code[uri^="wc:"]')
  await qr.waitFor({ timeout: 120_000 })
  pairingUri = await qr.getAttribute('uri')
  if (!pairingUri.startsWith('wc:'))
    throw new Error('The application did not expose a WalletConnect pairing URI.')
  await page.getByTestId('copy-wc2-uri').click()
  if ((await page.evaluate(() => navigator.clipboard.readText())) !== pairingUri)
    throw new Error('The standard modal copied a different pairing request.')
  report.checks.push('Standard modal rendered a real QR pairing and copied its exact link')
  await peer.pair({ uri: pairingUri })
  const session = await deadline(approved, 90_000, 'The relay did not deliver an approved session.')
  if (
    !session.namespaces.eip155.accounts.some((account) =>
      account.toLowerCase().endsWith(address.toLowerCase())
    )
  )
    throw new Error('The approved account changed.')
  const label = `${address.slice(0, 6)}…${address.slice(-4)}`
  await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible({
    timeout: 120_000
  })
  await page.waitForFunction(
    () => document.querySelector('.wallet-connect')?.dataset.walletStatus === 'connected',
    { timeout: 120_000 }
  )
  report.checks.push('Actual desktop QR pairing, relay session approval and connected account')
  const serverHtml = await (await context.request.get(base + '/dashboard')).text()
  report.serverWalletLabel = serverHtml
    .match(/class="wallet-connect"[^>]*>([\s\S]*?)<\/button>/)?.[1]
    .replace(/<!--[\s\S]*?-->/g, '')
  report.browserWalletLabel = label
  await save()
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 })
  await page.waitForFunction(
    () => document.querySelector('.wallet-connect')?.dataset.walletStatus === 'connected',
    { timeout: 120_000 }
  )
  await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible({
    timeout: 120_000
  })
  report.checks.push('Remote connector session restored after a real document reload')
  await page.getByRole('button', { name: label, exact: true }).click()
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Connect wallet', exact: true })).toBeVisible()
  report.checks.push('Application disconnect cleared the connected account')
  if (report.pageErrors.length || report.hydrationDiagnostics.length)
    throw new Error(
      'The real connector flow produced an uncaught browser error. Inspect the retained diagnostic.'
    )
  report.complete = true
  await save()
  console.log(JSON.stringify({ complete: true, checks: report.checks }))
} catch (error) {
  report.error = String(error instanceof Error ? error.message : error)
    .replaceAll(pairingUri ?? '[unused-pairing]', '[redacted pairing URI]')
    .slice(0, 2500)
  if (page) {
    await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {})
    report.alerts = await page
      .getByRole('alert')
      .allTextContents()
      .catch(() => [])
    report.dialog = (
      await page
        .getByRole('dialog')
        .innerText()
        .catch(() => '')
    ).slice(0, 4000)
  }
  await save()
  console.error(
    'WalletConnect qualification failed. Inspect the isolated report; no pairing URI was logged.'
  )
  process.exitCode = 1
} finally {
  if (peer)
    for (const session of Object.values(peer.getActiveSessions()))
      await peer
        .disconnectSession({ topic: session.topic, reason: getSdkError('USER_DISCONNECTED') })
        .catch(() => {})
  await browser?.close()
  if (core && typeof core.relayer.transportClose === 'function')
    await core.relayer.transportClose().catch(() => {})
}
process.exit(process.exitCode ?? 0)
