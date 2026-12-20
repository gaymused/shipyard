import type { NetworkId } from '@/types'

const probes = {
  'testnet-clarke': '0xF11efc110D15338a4c561BAC6fF82E03fE1bF1bb',
  'testnet-bradbury': '0x349A4fE228e1692c7B4047d973fa3acdfEd2BA7f',
} as const

export type ProbeDeployment = keyof typeof probes

export function isProbeDeployment(value: unknown): value is ProbeDeployment {
  return typeof value === 'string' && Object.hasOwn(probes, value)
}

export function finalizedProbeAddress(network: NetworkId) {
  return isProbeDeployment(network) ? probes[network] : undefined
}
