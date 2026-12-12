import { walletConnect } from '@wagmi/connectors/walletConnect'

// Provider initialization belongs to a browser connection or an existing session,
// never to an SSR request or a visitor who has not used WalletConnect.
export function deferredWalletConnect(
  parameters: Parameters<typeof walletConnect>[0]
): ReturnType<typeof walletConnect> {
  const factory = walletConnect(parameters)
  return (config) => {
    const connector = factory(config)
    const setup = connector.setup,
      authorized = connector.isAuthorized
    return {
      ...connector,
      async setup() {
        if (typeof window === 'undefined') return
        if ((await this.getRequestedChainsIds()).length) await setup?.call(this)
      },
      async isAuthorized() {
        if (typeof window === 'undefined' || !(await this.getRequestedChainsIds()).length)
          return false
        return authorized.call(this)
      },
    }
  }
}
