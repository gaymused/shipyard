/** Exercise the real MetaMask extension in an isolated qualification profile.
 * No personal browser profile, user wallet, production funds, or paid AI is used.
 * Automation dependencies are installed separately under .qualification/vendor-wallet.
 */
import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile, writeFile, access } from 'node:fs/promises'
import { createHash, randomBytes } from 'node:crypto'
import { generateMnemonic, english } from 'viem/accounts'

const root = resolve('.qualification/vendor-wallet')
const profileName = process.env.SHIPYARD_VENDOR_PROFILE ?? 'profile'
if (!/^profile(?:-[a-z0-9-]+)?$/.test(profileName))
  throw new Error('Use an isolated qualification profile name.')
const require = createRequire(join(root, 'package.json'))
const { chromium } = require('@playwright/test')
const { MetaMask } = await import(
  pathToFileURL(require.resolve('@synthetixio/synpress/playwright')).href
)
const { unzipArchive } = await import(
  pathToFileURL(require.resolve('@synthetixio/synpress-cache')).href
)
const version = '13.60.0'
// Verified against GitHub's official release asset metadata on 10 December 2026.
const expectedDigest = 'sha256:d05f308e6181f7d3a13802edadb25d2e7de312ad68c39f061afa9abec1de9c58'
const base = process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3012'
const domainReview = process.env.SHIPYARD_VENDOR_DOMAIN_REVIEW === '1'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname) &&
    !(domainReview && new URL(base).protocol === 'https:' && new URL(base).hostname.endsWith('.trycloudflare.com')))
  throw new Error('Use the owned local preview.')
await mkdir(root, { recursive: true })
const credentialPath = join(root, 'credentials.json')
let credentials
try {
  credentials = JSON.parse(await readFile(credentialPath, 'utf8'))
} catch (error) {
  if (error.code !== 'ENOENT') throw error
  credentials = { seed: generateMnemonic(english), password: randomBytes(24).toString('base64url') }
  await writeFile(credentialPath, JSON.stringify(credentials), { flag: 'wx' })
}
const report = {
  complete: false,
  vendor: 'MetaMask',
  version,
  checks: [],
  scope: 'Isolated official extension; no personal profile or production funds.'
}
const reportPath = join(root, domainReview ? 'domain-review-report.json' : 'report.json')
const save = () => writeFile(reportPath, JSON.stringify(report, null, 2))
await save()
let context
try {
  const asset = {
    name: `metamask-chrome-${version}.zip`,
    digest: expectedDigest,
    browser_download_url: `https://github.com/MetaMask/metamask-extension/releases/download/v${version}/metamask-chrome-${version}.zip`
  }
  const archivePath = join(root, asset.name)
  let bytes
  try {
    bytes = await readFile(archivePath)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const response = await fetch(asset.browser_download_url, {
      signal: AbortSignal.timeout(120_000)
    })
    if (!response.ok) throw new Error(`Official extension download returned ${response.status}.`)
    bytes = Buffer.from(await response.arrayBuffer())
    await writeFile(archivePath, bytes, { flag: 'wx' })
  }
  const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex')
  if (digest !== asset.digest)
    throw new Error('The extension archive digest does not match GitHub release metadata.')
  report.archiveDigest = digest
  report.releaseUrl = `https://github.com/MetaMask/metamask-extension/releases/tag/v${version}`
  const { outputPath } = await unzipArchive({ archivePath })
  const manifest = JSON.parse(await readFile(join(outputPath, 'manifest.json'), 'utf8'))
  if (manifest.version_name !== version || ![version, `${version}.0`].includes(manifest.version))
    throw new Error('The extension manifest version does not match.')
  report.manifestVersion = manifest.version
  report.stage = 'verified-extension'
  await save()
  await access(chromium.executablePath())
  context = await chromium.launchPersistentContext(join(root, profileName), {
    channel: 'chromium',
    headless: process.env.SHIPYARD_VENDOR_HEADED !== '1',
    args: [
      ...(process.env.SHIPYARD_VENDOR_HEADED === '1' ? ['--window-position=-2000,-2000'] : []),
      `--disable-extensions-except=${outputPath}`,
      `--load-extension=${outputPath}`
    ],
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce'
  })
  context.setDefaultTimeout(60_000)
  await context.addInitScript(() => {
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return
    const wrapped = new WeakSet()
    const observe = (provider) => {
      if (!provider?.request || wrapped.has(provider)) return
      wrapped.add(provider)
      const request = provider.request.bind(provider)
      provider.request = async (args) => {
        if (args.method !== 'eth_sendTransaction') return request(args)
        const transaction = args.params?.[0]
        const record = {
          method: args.method,
          from: transaction?.from,
          to: transaction?.to,
          chainId: transaction?.chainId,
          value: transaction?.value
        }
        const save = () =>
          localStorage.setItem('shipyard:qualification:wallet-request', JSON.stringify(record))
        save()
        try {
          const result = await request(args)
          record.hash = result
          save()
          return result
        } catch (error) {
          record.errorCode = error.code
          record.error = error.message
          save()
          throw error
        }
      }
    }
    addEventListener('eip6963:announceProvider', (event) => observe(event.detail?.provider))
    addEventListener('ethereum#initialized', () => observe(window.ethereum))
    addEventListener('DOMContentLoaded', () => observe(window.ethereum))
  })
  report.stage = 'launched-isolated-browser'
  await save()
  let worker = context.serviceWorkers()[0]
  if (!worker)
    worker = await context.waitForEvent('serviceworker', { timeout: 15_000 }).catch(() => null)
  let extensionId = worker ? new URL(worker.url()).host : undefined
  if (!extensionId) {
    const prior = JSON.parse(
      await readFile(join(root, 'authorization-failure-report.json'), 'utf8')
    )
    const observedIds = [
      ...new Set(
        prior.pages
          .filter((page) => page.url.startsWith('chrome-extension://'))
          .map((page) => new URL(page.url).host)
      )
    ]
    if (
      prior.archiveDigest !== digest ||
      observedIds.length !== 1 ||
      !/^[a-p]{32}$/.test(observedIds[0])
    )
      throw new Error('No verified extension identity is available to wake its idle worker.')
    extensionId = observedIds[0]
    report.wokePreviouslyObservedExtension = true
    await save()
  }
  let walletPage =
    context.pages().find((page) => page.url().startsWith(`chrome-extension://${extensionId}/`)) ??
    (await context.newPage())
  await walletPage.goto(`chrome-extension://${extensionId}/home.html`, { timeout: 120_000 })
  report.stage = 'opening-wallet'
  await save()
  const restart = walletPage.getByText('Restart MetaMask', { exact: true })
  const onboardingStep = () => walletPage.getByText('Maybe later', { exact: true })
    .or(walletPage.getByText('Continue', { exact: true }))
    .or(walletPage.getByText('Open wallet', { exact: true }))
  await walletPage
    .locator('[data-testid="unlock-password"],[data-testid="onboarding-import-wallet"]')
    .or(restart)
    .or(onboardingStep())
    .first()
    .waitFor({ timeout: 120_000 })
  if (await restart.isVisible()) {
    report.extensionStartupRestart = true
    await save()
    await restart.click()
  }
  // A restored extension tab can carry a failed startup screen while the fresh
  // tab is healthy. Use the visible unlock form in this isolated profile.
  for (const candidate of context.pages()) {
    if (
      candidate.url().startsWith(`chrome-extension://${extensionId}/`) &&
      (await candidate
        .locator('[data-testid="unlock-password"],[data-testid="onboarding-import-wallet"]')
        .first()
        .isVisible())
    ) {
      walletPage = candidate
      break
    }
  }
  const wallet = new MetaMask(context, walletPage, credentials.password, extensionId)
  await walletPage
    .locator('[data-testid="unlock-password"],[data-testid="onboarding-import-wallet"]')
    .or(onboardingStep())
    .first()
    .waitFor({ timeout: 120_000 })
  if (await walletPage.getByTestId('unlock-password').isVisible()) {
    await wallet.unlock()
    credentials.initialized = true
    await writeFile(credentialPath, JSON.stringify(credentials))
  } else if (await walletPage.getByTestId('onboarding-import-wallet').isVisible()) {
    try {
      await wallet.importWallet(credentials.seed)
    } catch (error) {
      // The installed helper predates the current passkey and analytics steps.
      // Continue only when the real isolated extension reached one of them.
      if (!walletPage.url().match(/\/onboarding\/(setup-passkey|metametrics|completion)/)) throw error
    }
    credentials.initialized = true
    await writeFile(credentialPath, JSON.stringify(credentials))
  } else if (!walletPage.url().includes('/onboarding/')) {
    await wallet.unlock()
  }
  // The current Windows extension offers a device passkey after password
  // import. Keep this disposable profile on its generated password.
  const deferPasskey = walletPage.getByText('Maybe later', { exact: true })
  report.stage = 'finishing-onboarding'
  await save()
  if (
    await deferPasskey
      .waitFor({ timeout: 10_000 })
      .then(() => true)
      .catch(() => false)
  )
    await deferPasskey.click()
  if (walletPage.isClosed()) {
    walletPage = await context.newPage()
    await walletPage.goto(`chrome-extension://${extensionId}/home.html`, { timeout: 120_000 })
  }
  await walletPage.waitForURL(
    (url) =>
      url.hash.includes('/metametrics') ||
      url.hash.includes('/completion') ||
      !url.hash.includes('/onboarding/'),
    { timeout: 30_000 }
  )
  if (walletPage.url().includes('/metametrics')) {
    const checkboxes = walletPage.locator('input[type="checkbox"]')
    for (let index = 0; index < (await checkboxes.count()); index++)
      await checkboxes.nth(index).setChecked(false)
    const switches = walletPage.locator('[role="switch"],[role="checkbox"]')
    for (let index = 0; index < (await switches.count()); index++)
      if ((await switches.nth(index).getAttribute('aria-checked')) === 'true')
        await switches.nth(index).click()
    await walletPage.getByText('Continue', { exact: true }).click()
  }
  await walletPage.waitForURL(
    (url) => url.hash.includes('/completion') || !url.hash.includes('/onboarding/'),
    { timeout: 30_000 }
  )
  if (walletPage.url().includes('/completion'))
    await walletPage.getByText('Open wallet', { exact: true }).click()
  for (const candidate of context.pages()) {
    if (candidate.url().startsWith(`chrome-extension://${extensionId}/home.html`) &&
        !candidate.url().includes('/onboarding/') && !candidate.url().includes('/unlock')) {
      walletPage = candidate
      break
    }
  }
  await walletPage.waitForURL((url) => !url.hash.includes('/onboarding/'), { timeout: 120_000 })
  report.checks.push('Official extension launched and isolated wallet unlocked')
  await save()
  const page = await context.newPage()
  await page.goto(base + '/dashboard', { waitUntil: 'domcontentloaded', timeout: 120_000 })
  await page.waitForFunction(
    () => document.querySelector('select[aria-label="Appearance"]')?.disabled === false,
    { timeout: 120_000 }
  )
  report.provider = await page.evaluate(async () => {
    const provider = window.ethereum
    if (!provider) return { present: false }
    const result = await Promise.race([
      provider.request({ method: 'eth_chainId' }).then((chain) => ({ chain })),
      new Promise((resolve) => setTimeout(() => resolve({ timedOut: true }), 10_000))
    ])
    return { present: true, isMetaMask: provider.isMetaMask === true, ...result }
  })
  await save()
  // A headless extension can retain a real request without opening its popup
  // window. Open the extension's own notification UI to inspect that request.
  let notification = context.pages().find((item) => item.url().includes(`/notification.html`))
  if (!notification) {
    notification = await context.newPage()
    await notification.goto(`chrome-extension://${extensionId}/notification.html`, {
      timeout: 120_000
    })
  }
  const authorized = await page.evaluate(() => window.ethereum.request({ method: 'eth_accounts' }))
  if (!Array.isArray(authorized) || !authorized.length) {
    await page.getByRole('button', { name: 'Connect wallet', exact: true }).click()
    await page.locator('w3m-modal').waitFor()
    const installed = page.getByRole('button', { name: /MetaMask/ })
    if (await installed.count()) await installed.first().click()
    else await page.getByText('Browser Wallet', { exact: true }).click()
    await notification.reload({ waitUntil: 'domcontentloaded' })
    if (domainReview) {
      await notification.getByText('Connect', { exact: true })
        .or(notification.getByText(/malicious|dangerous|risk|blocked|deceptive/i)).first().waitFor({ timeout: 120_000 })
      report.domainReviewPrompt = (await notification.locator('body').innerText()).slice(0, 6000)
      report.domainReviewOnly = true
      report.scope = 'Unapproved connection prompt in isolated MetaMask profile; no connection, message signature or transaction approved.'
      await notification.screenshot({ path: join(root, 'domain-review-prompt.png') })
      await save()
      await context.close()
      process.exit(0)
    }
    await notification.getByText('Connect', { exact: true }).click({ timeout: 120_000 })
  }
  const accounts = await page.evaluate(() => window.ethereum.request({ method: 'eth_accounts' }))
  if (!Array.isArray(accounts) || accounts.length !== 1 || !/^0x[0-9a-f]{40}$/i.test(accounts[0]))
    throw new Error('The actual wallet did not return one connected account.')
  const address = accounts[0]
  const label = `${address.slice(0, 6)}…${address.slice(-4)}`
  await page.getByRole('button', { name: label, exact: true }).waitFor({ timeout: 120_000 })
  await page.waitForFunction(
    () => document.querySelector('.wallet-connect')?.dataset.walletStatus === 'connected',
    { timeout: 120_000 }
  )
  report.account = address
  report.permissions = await page
    .evaluate(() => window.ethereum.request({ method: 'wallet_getPermissions' }))
    .catch(() => null)
  report.checks.push('Actual MetaMask connector approved a connection to Shipyard')
  await save()
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 })
  await page.waitForFunction(
    () => document.querySelector('.wallet-connect')?.dataset.walletStatus === 'connected',
    { timeout: 120_000 }
  )
  await page.getByRole('button', { name: label, exact: true }).waitFor({ timeout: 120_000 })
  report.checks.push('Real injected-wallet connection restored after document reload')
  report.stage = 'connection-restored'
  await save()
  if (process.env.SHIPYARD_VENDOR_INSPECT_ACTIVITY === '1') {
    await walletPage.getByText('Activity', { exact: true }).click()
    await walletPage
      .locator('[data-testid="transaction-list-item"],[data-testid="activity-list-item"]')
      .first()
      .waitFor({ timeout: 30_000 })
      .catch(() => {})
    report.activity = (await walletPage.locator('body').innerText()).slice(0, 8000)
    report.activityLinks = []
    for (const link of await walletPage.locator('a[href]').all())
      report.activityLinks.push({
        text: await link.innerText(),
        href: await link.getAttribute('href')
      })
    report.activityTestIds = []
    for (const element of await walletPage.locator('[data-testid]').all())
      report.activityTestIds.push(await element.getAttribute('data-testid'))
    report.diagnosticOnly = true
    await save()
    await context.close()
    process.exit(0)
  }
  const renewPermissions = async () => {
    await page.getByRole('button', { name: label, exact: true }).click()
    await page.getByRole('button', { name: 'Renew wallet permissions', exact: true }).click()
    await notification.reload({ waitUntil: 'domcontentloaded' })
    const permissionApproval = notification
      .getByText('Connect', { exact: true })
      .or(notification.getByText('Confirm', { exact: true }))
      .or(notification.getByText('Update', { exact: true }))
    await permissionApproval.first().waitFor({ timeout: 120_000 })
    report.permissionPrompt = (await notification.locator('body').innerText()).slice(0, 1800)
    await save()
    await permissionApproval.first().click()
    await page
      .getByRole('dialog', { name: 'Connected wallet', exact: true })
      .waitFor({ state: 'hidden', timeout: 120_000 })
    report.checks.push(
      'Explicit wallet permission renewal completed without submitting a transaction'
    )
    await save()
  }
  if (process.env.SHIPYARD_VENDOR_REAUTHORIZE === '1') await renewPermissions()
  if (process.env.SHIPYARD_VENDOR_WRITE === '1') {
    const writePath = join(root, 'browser-write.json')
    let write
    try {
      write = JSON.parse(await readFile(writePath, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      write = { account: address, reviewed: false, complete: false }
    }
    if (write.account.toLowerCase() !== address.toLowerCase())
      throw new Error('The retained browser-write account changed.')
    const saveWrite = () => writeFile(writePath, JSON.stringify(write, null, 2))
    const target = '0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b'
    const ownRecords = () =>
      page.evaluate(
        ({ account, target }) => {
          const records = JSON.parse(localStorage.getItem('shipyard:transactions:v1') ?? '[]')
          return records.filter(
            (item) =>
              item.account.toLowerCase() === account.toLowerCase() &&
              item.contractAddress?.toLowerCase() === target.toLowerCase() &&
              item.method === 'set_prefix'
          )
        },
        { account: address, target }
      )
    await page.goto(`${base}/interact/${target}?network=studionet`, {
      waitUntil: 'domcontentloaded',
      timeout: 120_000
    })
    await page
      .getByRole('heading', { name: 'Shipyard Package Qualification', exact: true })
      .waitFor({ timeout: 120_000 })
    const retained = await ownRecords()
    if (write.reviewed && !write.hash && retained.length) {
      write.hash = retained.at(-1).hash
      await saveWrite()
    }
    if (write.reviewed && !write.hash)
      throw new Error('Inspect the retained wallet approval before trying another submission.')
    if (!write.reviewed) {
      const previousHashes = (await ownRecords()).map((item) => item.hash)
      report.stage = 'preparing-application-write'
      await save()
      await page.getByLabel('Value prefix', { exact: true }).fill('Updated')
      await page.getByRole('button', { name: 'Review Set test value', exact: true }).click()
      const review = page.getByRole('dialog', { name: 'Review transaction', exact: true })
      // Network changes only; this loop stops before the application fee review.
      for (let attempt = 0; attempt < 40 && !(await review.isVisible()); attempt++) {
        if (notification.isClosed()) {
          notification = await context.newPage()
          await notification.goto(`chrome-extension://${extensionId}/notification.html`, {
            waitUntil: 'domcontentloaded',
            timeout: 120_000
          })
        } else if (attempt % 4 === 0) await notification.reload({ waitUntil: 'domcontentloaded' })
        await notification
          .getByText('Confirm', { exact: true })
          .or(notification.getByText('Switch network', { exact: true }))
          .or(notification.getByText('Approve', { exact: true }))
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => {})
        const approve = notification.getByText('Approve', { exact: true })
        const change = notification.getByText('Switch network', { exact: true })
        if (await notification.getByText('Add Studionet', { exact: true }).isVisible())
          await notification.getByText('Confirm', { exact: true }).click()
        else if (await approve.isVisible()) await approve.click()
        else if (await change.isVisible()) await change.click()
        report.networkApprovalAttempt = attempt + 1
        await save()
        await review.waitFor({ timeout: 5000 }).catch(() => {})
      }
      await review.waitFor({ timeout: 120_000 })
      if (
        report.networkApprovalAttempt &&
        process.env.SHIPYARD_VENDOR_REAUTHORIZE_AFTER_NETWORK === '1'
      ) {
        await review.getByRole('button', { name: 'Cancel', exact: true }).click()
        await renewPermissions()
        await page.getByRole('button', { name: 'Review Set test value', exact: true }).click()
        await review.waitFor({ timeout: 120_000 })
      }
      const amount = await review
        .locator('dl > div')
        .filter({ has: page.getByText('Protocol fee deposit', { exact: true }) })
        .locator('dd')
        .innerText()
      const match = amount.match(/^(\d+(?:\.\d+)?) GEN$/)
      if (!match || Number(match[1]) > 0.02)
        throw new Error('The browser action exceeds its 0.02 test GEN protocol deposit ceiling.')
      const transfer = await review
        .locator('dl > div')
        .filter({ has: page.getByText('GEN sent to the contract', { exact: true }) })
        .locator('dd')
        .innerText()
      if (transfer !== '0 GEN') throw new Error('The browser fixture excludes transferred GEN.')
      write.reviewed = true
      write.maximumDepositGEN = match[1]
      await saveWrite()
      await review.getByRole('button', { name: 'Continue to wallet', exact: true }).click()
      await notification.reload({ waitUntil: 'domcontentloaded' })
      await notification.getByText('Confirm', { exact: true }).click({ timeout: 120_000 })
      await page.waitForFunction(
        ({ account, target, previousHashes }) =>
          JSON.parse(localStorage.getItem('shipyard:transactions:v1') ?? '[]').some(
            (item) =>
              item.account.toLowerCase() === account.toLowerCase() &&
              item.contractAddress?.toLowerCase() === target.toLowerCase() &&
              item.method === 'set_prefix' &&
              !previousHashes.includes(item.hash)
          ),
        { account: address, target, previousHashes },
        { timeout: 120_000 }
      )
      write.hash = (await ownRecords())
        .filter((item) => !previousHashes.includes(item.hash))
        .at(-1).hash
      await saveWrite()
    }
    await page.goto(base + '/history', { waitUntil: 'domcontentloaded', timeout: 120_000 })
    const historyItem = page
      .getByRole('region', { name: 'Transaction status', exact: true })
      .filter({ hasText: write.hash })
    await historyItem.waitFor({ timeout: 120_000 })
    const resume = historyItem.getByRole('button', { name: 'Resume tracking', exact: true })
    if (await resume.count()) await resume.click()
    await page.waitForFunction(
      (hash) =>
        JSON.parse(localStorage.getItem('shipyard:transactions:v1') ?? '[]').some(
          (item) =>
            item.hash === hash &&
            item.phase === 'finalized' &&
            item.successful &&
            item.consensusOutcome === 'accepted'
        ),
      write.hash,
      { timeout: 180_000 }
    )
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 })
    const current = (await ownRecords()).find((item) => item.hash === write.hash)
    if (!current?.successful || current.consensusOutcome !== 'accepted')
      throw new Error('The reloaded browser record did not preserve an accepted action.')
    write.transaction = current
    await page.goto(`${base}/interact/${target}?network=studionet`, {
      waitUntil: 'domcontentloaded',
      timeout: 120_000
    })
    await page
      .getByRole('button', { name: 'Read test value', exact: true })
      .click({ timeout: 120_000 })
    await page
      .getByText('Updated from a multi-file package', { exact: true })
      .waitFor({ timeout: 120_000 })
    write.complete = true
    await saveWrite()
    report.checks.push(
      'Real funded MetaMask action, bounded fee review, accepted finalization, reload and read-back without editing Python'
    )
  }
  report.complete = true
  await save()
  console.log(JSON.stringify({ complete: report.complete, version, checks: report.checks }))
} catch (error) {
  // Playwright errors can include locator inputs. Never retain credential text.
  let message = error instanceof Error ? error.message : 'Vendor wallet qualification failed.'
  for (const secret of [credentials.seed, credentials.password])
    message = message.replaceAll(secret, '[redacted]')
  report.error = message.slice(0, 3000)
  if (context) {
    report.walletRequest = await context
      .pages()
      .find((page) => page.url().startsWith(base))
      ?.evaluate(() =>
        JSON.parse(localStorage.getItem('shipyard:qualification:wallet-request') ?? 'null')
      )
      .catch(() => null)
    report.pages = await Promise.all(
      context.pages().map(async (page) => ({
        url: page.url(),
        buttons: await page
          .getByRole('button')
          .allTextContents()
          .catch(() => []),
        body: (
          await page
            .locator('body')
            .innerText()
            .catch(() => '')
        )
          .slice(0, 2000)
          .replaceAll(credentials.seed, '[redacted]')
          .replaceAll(credentials.password, '[redacted]')
      }))
    )
  }
  await save()
  console.error(
    'Vendor wallet qualification failed. Inspect the isolated report; no credentials were logged.'
  )
  process.exitCode = 1
} finally {
  await context?.close()
}
