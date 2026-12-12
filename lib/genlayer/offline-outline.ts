import type { ContractMethod, ContractParam, ParamType, ParsedContract } from '@/types'

// An offline outline, never a Python evaluator or a substitute for VM schema.
// Preserve offsets while hiding strings/comments so punctuation in defaults and
// docstrings cannot masquerade as Python declarations.
export function maskPython(source: string): string {
  const output = source.split('')
  let index = 0
  const hide = (from: number, to: number) => {
    for (let cursor = from; cursor < to; cursor++)
      if (source[cursor] !== '\n' && source[cursor] !== '\r') output[cursor] = ' '
  }
  while (index < source.length) {
    if (source[index] === '#') {
      const end = source.indexOf('\n', index)
      hide(index, end < 0 ? source.length : end)
      index = end < 0 ? source.length : end
    } else if (source[index] === '"' || source[index] === "'") {
      const start = index,
        quote = source[index],
        triple = source.slice(index, index + 3) === quote.repeat(3)
      const delimiter = triple ? quote.repeat(3) : quote
      index += delimiter.length
      while (index < source.length) {
        if (source[index] === '\\') {
          index += 2
          continue
        }
        if (source.slice(index, index + delimiter.length) === delimiter) {
          index += delimiter.length
          break
        }
        index++
      }
      hide(start, Math.min(index, source.length))
    } else index++
  }
  return output.join('')
}

function splitPositions(mask: string, separator: string): number[] {
  const positions: number[] = []
  let depth = 0
  for (let index = 0; index < mask.length; index++) {
    if ('([{'.includes(mask[index])) depth++
    else if (')]}'.includes(mask[index])) depth--
    else if (mask[index] === separator && depth === 0) positions.push(index)
  }
  return positions
}
function paramType(type: string): ParamType {
  const value = type.trim().toLowerCase()
  if (value === 'str' || value === 'float' || value === 'bool') return value
  if (value === 'int' || value === 'bigint' || /^[ui](8|16|32|64|128|160|256)$/.test(value))
    return 'int'
  if (/^list\b/.test(value)) return 'list'
  if (/^dict\b/.test(value)) return 'dict'
  return 'unknown'
}
function parameters(source: string, mask: string): ContractParam[] {
  const boundaries = [-1, ...splitPositions(mask, ','), source.length]
  return boundaries.slice(1).flatMap((end, index) => {
    const start = boundaries[index] + 1,
      raw = source.slice(start, end).trim(),
      code = mask.slice(start, end)
    if (!raw || /^(self|cls|\*|\/)\s*$/.test(raw)) return []
    const equals = splitPositions(code, '=')[0],
      colon = splitPositions(code, ':')[0]
    const headEnd = Math.min(equals ?? code.length, colon ?? code.length)
    const name = code.slice(0, headEnd).trim()
    if (!/^[A-Za-z_]\w*$/.test(name))
      throw new Error('Variadic or incomplete Python arguments require the runtime schema.')
    const rawType =
      colon === undefined
        ? undefined
        : source.slice(start + colon + 1, start + (equals ?? code.length)).trim()
    return [
      {
        name,
        type: paramType(rawType ?? ''),
        ...(rawType ? { rawType } : {}),
        required: equals === undefined,
        ...(equals === undefined
          ? {}
          : { defaultValue: source.slice(start + equals + 1, end).trim() }),
      },
    ]
  })
}
function indentation(value: string) {
  return value.replace(/\t/g, '        ').length
}

export function offlineOutline(source: string): ParsedContract {
  if (new TextEncoder().encode(source).byteLength > 131_072)
    throw new Error('Contract source exceeds the supported single-file size.')
  const mask = maskPython(source)
  const declaration =
    /^class\s+(\w+)\s*\(\s*gl\.(?:contract\.)?Contract\s*\)\s*:/m.exec(mask) ??
    /^@gl\.contract[^\n]*\nclass\s+(\w+)[^\n]*:/m.exec(mask)
  const empty = {
    className: '',
    constructorParams: [],
    methods: [],
    stateVariables: [],
    raw: source,
  }
  if (!declaration) return empty
  const start = declaration.index + declaration[0].length
  const following = /\n(?=[A-Za-z_@])/.exec(mask.slice(start))
  const end = following ? start + following.index : source.length
  const body = source.slice(start, end),
    bodyMask = mask.slice(start, end)
  const definitions = [...bodyMask.matchAll(/^([ \t]+)def\s+(\w+)\s*\(/gm)]
  const directIndent = Math.min(...definitions.map((match) => indentation(match[1])))
  const methods: ContractMethod[] = []
  let constructorParams: ContractParam[] = []
  for (const match of definitions) {
    if (indentation(match[1]) !== directIndent) continue
    const open = match.index! + match[0].length - 1
    let close = open + 1,
      depth = 1
    for (; close < bodyMask.length; close++) {
      if (bodyMask[close] === '(') depth++
      else if (bodyMask[close] === ')' && --depth === 0) break
    }
    if (close >= bodyMask.length) throw new Error('The Python signature is incomplete.')
    const params = parameters(body.slice(open + 1, close), bodyMask.slice(open + 1, close))
    if (match[2] === '__init__') {
      constructorParams = params
      continue
    }
    const priorLines = bodyMask.slice(0, match.index).split('\n')
    const decorators: string[] = []
    for (let index = priorLines.length - 1; index >= 0; index--) {
      const line = priorLines[index].trim()
      if (!line) continue
      if (!line.startsWith('@')) break
      decorators.push(line)
    }
    const publicMethod = decorators
      .join('\n')
      .match(/@gl\.public\.(view|write)(\.payable)?(?:\(\s*\))?\s*(?:\n|$)/)
    if (!publicMethod) continue
    const tail = bodyMask.slice(close + 1).match(/^\s*(?:->\s*([^:\n]+))?\s*:/)
    if (!tail) throw new Error('The Python signature is incomplete.')
    methods.push({
      name: match[2],
      type: publicMethod[1] === 'view' ? 'read' : 'write',
      payable: publicMethod[2] === '.payable',
      params,
      returnType: tail[1]?.trim() ?? 'None',
    })
  }
  const stateVariables = [...bodyMask.matchAll(/^([ \t]+)(\w+)\s*:\s*([^\n=]+)\s*$/gm)]
    .filter((match) => indentation(match[1]) === directIndent)
    .map((match) => ({ name: match[2], type: match[3].trim() }))
  return { className: declaration[1], constructorParams, methods, stateVariables, raw: source }
}
