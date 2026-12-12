export interface WalletRequest {
  method: string
  params?: readonly unknown[] | Record<string, unknown>
}
export interface WalletProvider {
  request: (request: WalletRequest) => Promise<unknown>
}

export function asWalletProvider(value: unknown): WalletProvider {
  if (
    !value ||
    typeof value !== 'object' ||
    !('request' in value) ||
    typeof value.request !== 'function'
  ) {
    throw new Error('The connected wallet does not provide an EIP-1193 request interface.')
  }
  return value as WalletProvider
}

let activeSigner = false
export async function withWalletLock<T>(operation: () => Promise<T>): Promise<T> {
  if (activeSigner)
    throw new Error(
      'Another wallet request is in progress. Complete it before starting another transaction.'
    )
  activeSigner = true
  try {
    return await operation()
  } finally {
    activeSigner = false
  }
}
