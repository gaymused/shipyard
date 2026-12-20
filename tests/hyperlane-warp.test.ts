import { describe, expect, it } from 'vitest'
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, erc20Abi, zeroAddress, type Address, type Hex } from 'viem'
import { draftHyperlaneWarpTransfer, hyperlaneWarpAllowanceCall, hyperlaneWarpQuoteCall, matchesHyperlaneWarpTransfer, reviewHyperlaneWarpAllowance } from '@/lib/bridge/hyperlane-warp'

const address = (value: string): Address => `0x${value.repeat(40)}`
const hash = (value: string): Hex => `0x${value.repeat(64)}`
const source = { chainId: 4221, genesisHash: hash('1'), domain: 4221, router: address('1'), token: zeroAddress }
const destination = { chainId: 84532, genesisHash: hash('2'), domain: 84532, router: address('2'), token: address('3') }
const tuple = [{ type: 'tuple[]', components: [{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint256' }] }] as const
const floorQuote = 2_500_000_000_000_000_001n
const encode = (token: Address, total = floorQuote, dispatch = 0n, tail = 0n) => encodeAbiParameters(tuple, [[
  { token: zeroAddress, amount: dispatch }, { token, amount: total }, { token, amount: tail },
]])

function fixture(reversed = false) {
  const intent = { source: reversed ? destination : source, destination: reversed ? source : destination,
    account: address('4'), recipient: address('5'), amount: 1n }
  const observation = { ...hyperlaneWarpQuoteCall(intent), genesisHash: intent.source.genesisHash,
    blockHash: hash('a'), result: encode(intent.source.token), observedAt: 1_000 }
  return { intent, observation, now: 1_001, maxNativeValue: floorQuote, maxSourceDebit: floorQuote }
}

describe('disabled Hyperlane testnet draft', () => {
  it('uses the inclusive native quote total and binds the exact transfer', () => {
    const input = fixture()
    const draft = draftHyperlaneWarpTransfer(input)
    expect(draft).toMatchObject({ executionAllowed: false, sourceDebit: floorQuote, nativeValue: floorQuote,
      allowanceRequired: null, transaction: { chainId: 4221, value: String(floorQuote) } })
    expect(matchesHyperlaneWarpTransfer(input, draft.transaction)).toBe(true)
    expect(matchesHyperlaneWarpTransfer(input, { ...draft.transaction, value: String(floorQuote + 1n) })).toBe(false)
    expect(matchesHyperlaneWarpTransfer(input, { ...draft.transaction, data: `${draft.transaction.data}00` })).toBe(false)
  })

  it('exposes exact collateral debit without creating an approval transaction', () => {
    const input = fixture(true)
    const draft = draftHyperlaneWarpTransfer(input)
    expect(draft).toMatchObject({ executionAllowed: false, nativeValue: 0n,
      allowanceRequired: { token: destination.token, spender: destination.router, amount: floorQuote },
      transaction: { chainId: 84532, value: '0' } })
    expect(matchesHyperlaneWarpTransfer(input, { ...draft.transaction, to: address('7') })).toBe(false)
  })

  it('only drafts an exact approval when the pinned collateral allowance is zero', () => {
    const input = fixture(true)
    const call = hyperlaneWarpAllowanceCall(input.intent)!
    expect(hyperlaneWarpAllowanceCall(fixture().intent)).toBeNull()
    expect(decodeFunctionData({ abi: erc20Abi, data: call.data })).toEqual({ functionName: 'allowance', args: [input.intent.account, destination.router] })
    const observe = (result: bigint) => ({ ...input.observation, ...call,
      result: encodeFunctionResult({ abi: erc20Abi, functionName: 'allowance', result }) })
    const review = reviewHyperlaneWarpAllowance(input, observe(0n))
    expect(review).toMatchObject({ status: 'approval-required', executionAllowed: false,
      approval: { chainId: 84532, from: input.intent.account, to: destination.token, value: '0' } })
    expect(decodeFunctionData({ abi: erc20Abi, data: review.approval!.data as Hex })).toEqual({ functionName: 'approve', args: [destination.router, floorQuote] })
    expect(reviewHyperlaneWarpAllowance(input, observe(floorQuote))).toEqual({ status: 'exact', approval: null, executionAllowed: false })
    for (const value of [1n, floorQuote + 1n, (1n << 256n) - 1n]) {
      expect(reviewHyperlaneWarpAllowance(input, observe(value))).toEqual({ status: 'reconciliation-required', approval: null, executionAllowed: false })
    }
    for (const altered of [{ blockHash: hash('9') }, { from: address('9') }, { to: address('9') },
      { data: '0x' as Hex }, { result: '0x' as Hex }, { chainId: 4221 }, { observedAt: 999 }, { observedAt: 1_002 }]) {
      expect(() => reviewHyperlaneWarpAllowance(input, { ...observe(0n), ...altered })).toThrow('Unbound collateral allowance')
    }
    const unlimited = (1n << 256n) - 1n
    expect(() => reviewHyperlaneWarpAllowance({ ...input, maxSourceDebit: unlimited,
      observation: { ...input.observation, result: encode(destination.token, unlimited) } }, observe(0n))).toThrow('Unlimited collateral approval')
  })

  it('enforces both reviewed ceilings and rejects unobserved quote components', () => {
    const native = fixture()
    expect(() => draftHyperlaneWarpTransfer({ ...native, maxNativeValue: floorQuote - 1n })).toThrow('reviewed limits')
    const collateral = fixture(true)
    expect(() => draftHyperlaneWarpTransfer({ ...collateral, maxSourceDebit: floorQuote - 1n })).toThrow('reviewed limits')
    for (const result of [encode(destination.token, floorQuote, 3n), encode(destination.token, floorQuote, 0n, 3n)]) {
      expect(() => draftHyperlaneWarpTransfer({ ...collateral, observation: { ...collateral.observation, result } })).toThrow('Unexpected Hyperlane fee')
    }
  })

  it('rejects stale, sibling, account and recipient mismatches before construction', () => {
    const input = fixture()
    for (const observation of [{ ...input.observation, observedAt: 0, blockHash: hash('0') },
      { ...input.observation, genesisHash: hash('9') }, { ...input.observation, from: address('8') }]) {
      expect(() => draftHyperlaneWarpTransfer({ ...input, observation })).toThrow('Unbound or stale')
    }
    expect(() => draftHyperlaneWarpTransfer({ ...input, now: 61_000 })).toThrow('Unbound or stale')
    expect(() => draftHyperlaneWarpTransfer({ ...input, intent: { ...input.intent, recipient: address('9') } })).toThrow('Unbound or stale')
  })

  it('rejects unexpected assets or noncanonical quote encoding', () => {
    const input = fixture(true)
    expect(() => draftHyperlaneWarpTransfer({ ...input, observation: { ...input.observation,
      result: encode(address('7')) } })).toThrow('Unexpected Hyperlane fee')
    expect(() => draftHyperlaneWarpTransfer({ ...input, observation: { ...input.observation,
      result: `${input.observation.result}00` } })).toThrow('Unsupported Hyperlane quote layout')
  })

  it('refuses Mainnet or a mismatched domain before forming a call', () => {
    const { intent } = fixture()
    expect(() => hyperlaneWarpQuoteCall({ ...intent, source: { ...source, chainId: 42424242, domain: 42424242 } })).toThrow('Unsupported')
    expect(() => hyperlaneWarpQuoteCall({ ...intent, destination: { ...destination, domain: 4221 } })).toThrow('Unsupported')
  })
})
