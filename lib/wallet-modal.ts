import type { Config } from 'wagmi'
import { getWalletAdapter, walletNetworks, walletProjectId } from './wagmi'
import type { AppKit } from '@reown/appkit/react'

let initialization: Promise<AppKit> | undefined
let owner: Config | undefined
/** Browser-only singleton. Server renders still receive independent Wagmi configs. */
export async function walletModal(config: Config) {
  if (typeof window === 'undefined') throw new Error('Open wallet connection in your browser.')
  if (!window.isSecureContext)
    throw new Error('Wallet connection requires HTTPS. Open the secure Shipyard address and retry.')
  if (!walletProjectId)
    throw new Error('Wallet connection is not configured. Contact Shipyard support.')
  if (initialization && owner !== config)
    throw new Error('Wallet configuration changed. Reload before connecting.')
  if (!initialization) {
    owner = config
    initialization = (async () => {
      const adapter = getWalletAdapter(config)
      if (!adapter) throw new Error('Wallet configuration is unavailable. Reload and retry.')
      const { createAppKit } = await import('@reown/appkit/react')
      const modal = createAppKit({
        adapters: [adapter],
        networks: [...walletNetworks],
        defaultNetwork: walletNetworks[0],
        projectId: walletProjectId,
        metadata: {
          name: 'Shipyard',
          description: 'Applications on GenLayer',
          url: window.location.origin,
          icons: [new URL('/icon.svg', window.location.origin).href]
        },
        allWallets: 'SHOW',
        // The directory's custom-chain filter omits Zerion. Its official listing
        // is featured explicitly; this does not certify every wallet operation.
        featuredWalletIds: [
          'c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96',
          'ecc4036f814562b41a5268adc86270fba1365471402006302e70169465b7ac18',
          '18388be9ac2d02726dbac9777c96efaac06d744b2f6d580fccdd4127a6d01fd1',
          '1ae92b26df02f0abca6304df07debccd18262fdf5fe82daa81593582dac9a369',
          '4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0'
        ],
        enableInjected: false,
        enableCoinbase: false,
        // EIP-6963 and the existing injected connector discover installed wallets.
        // Account creation, swaps, purchases, and wallet history are outside this flow.
        features: {
          email: false,
          socials: [],
          analytics: false,
          swaps: false,
          onramp: false,
          history: false,
          send: false,
          receive: false,
          allWallets: true,
          pay: false
        },
        themeMode: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
        themeVariables: {
          '--w3m-accent': getComputedStyle(document.documentElement)
            .getPropertyValue('--sy-text')
            .trim(),
          '--w3m-font-family': '"Space Grotesk", sans-serif',
          '--w3m-border-radius-master': '2px',
          '--w3m-z-index': 1000
        },
        privacyPolicyUrl: new URL('/privacy', window.location.origin).href,
        termsConditionsUrl: new URL('/terms', window.location.origin).href
      })
      const syncTheme = () => {
        modal.setThemeMode(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
        modal.setThemeVariables({
          '--w3m-accent': getComputedStyle(document.documentElement)
            .getPropertyValue('--sy-text')
            .trim()
        })
      }
      window.addEventListener('shipyard:appearance-changed', syncTheme)
      await modal.ready()
      let connectionTimer: ReturnType<typeof setTimeout> | undefined
      modal.subscribeWalletConnectUri(() => {
        const state = modal.getWalletConnectUri()
        if (state.wcUri || state.wcError || !state.wcFetchingUri) {
          if (connectionTimer) clearTimeout(connectionTimer)
          connectionTimer = undefined
        }
        if (state.wcError)
          modal.showErrorMessage(
            'WalletConnect could not reach its relay. Check your connection, then retry or choose an installed wallet.'
          )
        if (state.wcFetchingUri && !state.wcUri && !connectionTimer)
          connectionTimer = setTimeout(() => {
            connectionTimer = undefined
            if (!modal.getWalletConnectUri().wcUri)
              modal.showErrorMessage(
                'The WalletConnect relay is taking too long. Check your connection, close this request, and retry or choose an installed wallet.'
              )
          }, 25000)
      })
      try {
        localStorage.setItem('shipyard:wallet-modal-initialized', '1')
      } catch {
        /* Connection does not require this hint. */
      }
      return modal
    })().catch((cause) => {
      initialization = undefined
      owner = undefined
      throw cause
    })
  }
  return initialization
}
