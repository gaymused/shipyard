import 'server-only'
import { decodeFunctionResult, encodeFunctionData, encodeFunctionResult, erc20Abi, isAddress, padHex, parseAbi,
  zeroAddress, type Address, type Hex } from 'viem'
import type { UnsignedTransaction } from '@/lib/guardian/policy'

const warpRouter = parseAbi([
  'function quoteTransferRemote(uint32 destination, bytes32 recipient, uint256 amount) view returns ((address token, uint256 amount)[])',
  'function transferRemote(uint32 destination, bytes32 recipient, uint256 amount) payable returns (bytes32)',
])
const genesisHash = /^0x[0-9a-f]{64}$/i
const maxUint256 = (1n << 256n) - 1n
const address = (value: string) => isAddress(value) && value.toLowerCase() !== zeroAddress
const quoteLifetimeMs = 60_000

type Endpoint = {
  chainId: number
  genesisHash: Hex
  domain: number
  router: Address
  token: Address
}
type TransferIntent = {
  source: Endpoint
  destination: Endpoint
  account: Address
  recipient: Address
  amount: bigint
}
type QuoteObservation = {
  chainId: number
  genesisHash: Hex
  blockHash: Hex
  from: Address
  to: Address
  data: Hex
  result: Hex
  observedAt: number
}
type DraftInput = {
  intent: TransferIntent
  observation: QuoteObservation
  maxNativeValue: bigint
  maxSourceDebit: bigint
  now: number
}

function validEndpoint(endpoint: Endpoint) {
  return endpoint.domain === endpoint.chainId && genesisHash.test(endpoint.genesisHash) &&
    !/^0x0{64}$/i.test(endpoint.genesisHash) && address(endpoint.router) &&
    ((endpoint.chainId === 4221 && endpoint.token.toLowerCase() === zeroAddress) ||
      (endpoint.chainId === 84532 && address(endpoint.token)))
}

/** This helper is limited to the inspected testnet ABI. Callers must establish
 * the endpoint configuration and independent read provenance before using a draft. */
export function hyperlaneWarpQuoteCall(intent: TransferIntent) {
  const { source, destination, account, recipient, amount } = intent
  if (!validEndpoint(source) || !validEndpoint(destination) || source.chainId === destination.chainId ||
      !address(account) || !address(recipient) || typeof amount !== 'bigint' || amount <= 0n || amount > maxUint256) {
    throw new Error('Unsupported Hyperlane testnet intent.')
  }
  const args = [destination.domain, padHex(recipient, { size: 32 }), amount] as const
  return { chainId: source.chainId, from: account, to: source.router,
    data: encodeFunctionData({ abi: warpRouter, functionName: 'quoteTransferRemote', args }) }
}

/** Prepare an unsigned inspection draft. No provider registration, approval,
 * signature or execution capability is granted by this helper. */
export function draftHyperlaneWarpTransfer(input: DraftInput) {
  const { intent, observation, now, maxNativeValue, maxSourceDebit } = input
  const { source, destination, account, recipient, amount } = intent
  const call = hyperlaneWarpQuoteCall(intent)
  if (observation.chainId !== call.chainId || observation.genesisHash.toLowerCase() !== source.genesisHash.toLowerCase() ||
      !genesisHash.test(observation.blockHash) || /^0x0{64}$/i.test(observation.blockHash) ||
      observation.from.toLowerCase() !== call.from.toLowerCase() ||
      observation.to.toLowerCase() !== call.to.toLowerCase() || observation.data.toLowerCase() !== call.data.toLowerCase() ||
      !Number.isSafeInteger(now) || !Number.isSafeInteger(observation.observedAt) || observation.observedAt < 0 ||
      observation.observedAt > now || now - observation.observedAt >= quoteLifetimeMs) {
    throw new Error('Unbound or stale Hyperlane quote observation.')
  }
  // The inspected route exposes exactly three ordered components and only
  // the inclusive middle component was nonzero in the live observations.
  if (!/^0x[0-9a-f]{512}$/i.test(observation.result)) throw new Error('Unsupported Hyperlane quote layout.')
  const components = decodeFunctionResult({ abi: warpRouter, functionName: 'quoteTransferRemote', data: observation.result })
  const encoded = encodeFunctionResult({ abi: warpRouter, functionName: 'quoteTransferRemote', result: components })
  const token = source.token.toLowerCase()
  if (encoded.toLowerCase() !== observation.result.toLowerCase() || components.length !== 3 ||
      components[0].token.toLowerCase() !== zeroAddress || components[0].amount !== 0n ||
      components[1].token.toLowerCase() !== token || components[1].amount < amount ||
      components[2].token.toLowerCase() !== token || components[2].amount !== 0n) {
    throw new Error('Unexpected Hyperlane fee denomination or amount.')
  }
  const sourceDebit = components[1].amount
  const nativeValue = token === zeroAddress ? sourceDebit : 0n
  if (typeof maxNativeValue !== 'bigint' || typeof maxSourceDebit !== 'bigint' ||
      maxNativeValue < 0n || maxNativeValue > maxUint256 || maxSourceDebit <= 0n || maxSourceDebit > maxUint256 ||
      nativeValue > maxNativeValue || sourceDebit > maxSourceDebit) {
    throw new Error('Hyperlane quote exceeds the reviewed limits.')
  }
  const transaction: UnsignedTransaction = {
    chainId: source.chainId,
    from: account,
    to: source.router,
    data: encodeFunctionData({ abi: warpRouter, functionName: 'transferRemote',
      args: [destination.domain, padHex(recipient, { size: 32 }), amount] }),
    value: nativeValue.toString(),
  }
  return { transaction, sourceDebit, nativeValue, allowanceRequired: token === zeroAddress ? null :
    { token: source.token, spender: source.router, amount: sourceDebit }, executionAllowed: false as const }
}

/** Compare provider-supplied calldata with a draft built from the bound quote. */
export function matchesHyperlaneWarpTransfer(input: DraftInput, candidate: UnsignedTransaction): boolean {
  try {
    const { transaction } = draftHyperlaneWarpTransfer(input)
    return candidate.chainId === transaction.chainId && address(candidate.from) && address(candidate.to) &&
      candidate.from.toLowerCase() === transaction.from.toLowerCase() && candidate.to.toLowerCase() === transaction.to.toLowerCase() &&
      candidate.data.toLowerCase() === transaction.data.toLowerCase() && candidate.value === transaction.value
  } catch { return false }
}

/** Exact collateral allowance read for the same owner, token and router as the quote. */
export function hyperlaneWarpAllowanceCall(intent: TransferIntent) {
  hyperlaneWarpQuoteCall(intent)
  const { account, source } = intent
  if (source.token.toLowerCase() === zeroAddress) return null
  return { chainId: source.chainId, from: account, to: source.token,
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'allowance', args: [account, source.router] }) }
}

/** An approval draft requires an observed zero allowance. An exact existing
 * allowance needs no approval. Other allowances require separate reconciliation. */
export function reviewHyperlaneWarpAllowance(input: DraftInput, observation: QuoteObservation) {
  const call = hyperlaneWarpAllowanceCall(input.intent)
  const { allowanceRequired } = draftHyperlaneWarpTransfer(input)
  if (!call || !allowanceRequired) throw new Error('Native transfers have no token allowance.')
  if (allowanceRequired.amount === maxUint256) throw new Error('Unlimited collateral approval is unsupported.')
  const { blockHash, genesisHash, observedAt } = input.observation
  if (observation.chainId !== call.chainId || observation.genesisHash.toLowerCase() !== genesisHash.toLowerCase() ||
      observation.blockHash.toLowerCase() !== blockHash.toLowerCase() || observation.from.toLowerCase() !== call.from.toLowerCase() ||
      observation.to.toLowerCase() !== call.to.toLowerCase() || observation.data.toLowerCase() !== call.data.toLowerCase() ||
      !Number.isSafeInteger(observation.observedAt) || observation.observedAt < observedAt || observation.observedAt > input.now ||
      !/^0x[0-9a-f]{64}$/i.test(observation.result)) throw new Error('Unbound collateral allowance observation.')
  const allowance = decodeFunctionResult({ abi: erc20Abi, functionName: 'allowance', data: observation.result })
  if (allowance === allowanceRequired.amount) return { status: 'exact', approval: null, executionAllowed: false } as const
  if (allowance !== 0n) return { status: 'reconciliation-required', approval: null, executionAllowed: false } as const
  const approval: UnsignedTransaction = { chainId: call.chainId, from: call.from, to: call.to, value: '0',
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [allowanceRequired.spender, allowanceRequired.amount] }) }
  return { status: 'approval-required', approval, executionAllowed: false } as const
}
