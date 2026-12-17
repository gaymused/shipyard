/** Only implemented public products belong here. Shared by footer and shell isolation. */
export const PUBLIC_PRODUCTS = [
  { path: '/networks', label: 'Networks' },
  { path: '/faucet', label: 'Faucet directory' },
  { path: '/testnet', label: 'Testnet readiness' }
] as const
export const isPublicProductPath = (path: string) => PUBLIC_PRODUCTS.some(product => product.path === path)
