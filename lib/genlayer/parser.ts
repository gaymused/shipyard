import { CURRENT_RUNNER_HASH, DEPRECATED_FLOATING_TAGS, isKnownRunnerHash } from './runners'
import { maskPython, offlineOutline } from './offline-outline'

export const parseContract = offlineOutline

export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
}

export function validateContract(source: string): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!source.trim()) {
    errors.push('Contract source is empty.')
    return { valid: false, errors, warnings }
  }

  if (!source.includes('from genlayer import') && !/^import\s+genlayer\s+as\s+gl\b/m.test(source)) {
    errors.push('Import the supported GenLayer contract library.')
  }

  const dependsMatch = source.match(/\{\s*"Depends"\s*:\s*"py-genlayer:([^"]+)"\s*\}/)
  if (!dependsMatch) {
    warnings.push(
      'No pinned runner header was found. The selected runtime must accept the source schema before deployment.'
    )
  } else {
    const fullTag = `py-genlayer:${dependsMatch[1]}`
    if (DEPRECATED_FLOATING_TAGS.includes(fullTag)) {
      errors.push(
        `Floating runner tag "${fullTag}" is unsupported. Select a pinned runner that matches this source from the compatibility manifest.`
      )
    } else if (!isKnownRunnerHash(dependsMatch[1])) {
      warnings.push(
        `Runner "${dependsMatch[1]}" is outside the compatibility manifest. A schema check on the selected runtime is required.`
      )
    }
  }

  const code = maskPython(source)
  if (dependsMatch?.[1] === CURRENT_RUNNER_HASH) {
    for (const [pattern, message] of [
      [
        /\bgl\.block\.timestamp\b/,
        'Use the transaction-pinned standard-library clock rather than gl.block.timestamp.'
      ],
      [
        /\bgl\.executor\b/,
        'Use supported gl.vm nondeterministic execution; gl.executor is not part of this pinned API.'
      ],
      [
        /\bgl\.vm\.run_nondet_unsafe\b/,
        'Use the current gl.vm.run_nondet operation rather than run_nondet_unsafe.'
      ],
      [
        /\bgl\.(?:exec_prompt|get_webpage)\s*\(/,
        'Use supported gl.nondet APIs inside a nondeterministic function.'
      ],
      [
        /\bgl\.nondet\.web\.get_webpage\s*\(/,
        'Use gl.nondet.web.render or gl.nondet.web.get; get_webpage is not part of this pinned web API.'
      ],
      [
        /\bgl\.eq_principle\.prompt_comparative\s*\(\s*[\w.]+\s*,\s*principle\s*=/,
        'Pass the comparative principle as the second positional argument on this pinned runner; principle= is unsupported.'
      ],
      [
        /\bgl\.get_contract_at\s*\(/,
        'Use gl.contract.get_at(address) on this pinned runner; gl.get_contract_at is unavailable.'
      ],
      [
        /\bgl\.contract_interface\b/,
        'Declare contract interfaces with gl.contract.interface on this pinned runner.'
      ],
      [
        /\bgl\.deploy_contract\s*\(/,
        'Use gl.contract.deploy on this pinned runner; gl.deploy_contract is unavailable.'
      ]
    ] as const)
      if (pattern.test(code)) errors.push(message)
  }
  const hasContractClass =
    code.match(/class\s+\w+\s*\(\s*gl\.(?:contract\.)?Contract\s*\)/) ||
    code.match(/@gl\.contract[^\n]*\n\s*class\s+\w+/)
  if (!hasContractClass) {
    errors.push(
      'Define a supported GenLayer contract class, such as class MyContract(gl.contract.Contract):'
    )
  }

  if (!/def\s+__init__\s*\(/.test(code)) {
    errors.push('Contract must define an __init__ constructor.')
  }

  return { valid: errors.length === 0, errors, warnings }
}
