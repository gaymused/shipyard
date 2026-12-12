import { describe, expect, it } from 'vitest'
import { validateContract } from '@/lib/genlayer/parser'
import { CURRENT_RUNNER_HASH } from '@/lib/genlayer/runners'
const source = (body: string) =>
  `# { "Depends": "py-genlayer:${CURRENT_RUNNER_HASH}" }\nimport genlayer as gl\nclass Example(gl.contract.Contract):\n    def __init__(self):\n        pass\n    @gl.public.write\n    def run(self):\n        ${body}\n`
describe('known pinned-runtime API incompatibilities', () => {
  it.each([
    'gl.block.timestamp',
    'gl.executor.is_leader()',
    'gl.vm.run_nondet_unsafe(lambda: 1, lambda value: True)',
    'gl.exec_prompt("unsupported")',
    'gl.nondet.web.get_webpage("https://example.com")',
    'gl.eq_principle.prompt_comparative(candidate, principle="compare")',
    'gl.get_contract_at(address)',
    '@gl.contract_interface',
    'gl.deploy_contract(code=code)'
  ])('rejects a known incompatible API before schema acceptance: %s', (body) =>
    expect(validateContract(source(body)).valid).toBe(false)
  )
  it('accepts the observed positional comparative signature', () =>
    expect(
      validateContract(source('gl.eq_principle.prompt_comparative(candidate, "compare")')).valid
    ).toBe(true))
  it('accepts the versioned contract interaction namespace', () =>
    expect(validateContract(source('gl.contract.get_at(gl.message.contract_address)')).valid).toBe(
      true
    ))
  it('does not interpret quoted examples or comments as executable API usage', () =>
    expect(
      validateContract(source('text = "gl.block.timestamp" # gl.executor.is_leader()')).valid
    ).toBe(true))
})
