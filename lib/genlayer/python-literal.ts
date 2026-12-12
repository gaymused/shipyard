export type PythonLiteral =
  | string
  | bigint
  | number
  | boolean
  | null
  | PythonLiteral[]
  | { [key: string]: PythonLiteral }

// Bounded literal reader for offline defaults. Calls, names, operators, and
// comprehensions are deliberately unsupported. Source is never evaluated.
export function pythonLiteral(source: string): PythonLiteral {
  if (source.length > 32768) throw new Error('Default literal exceeds the supported size.')
  let index = 0
  const space = () => {
    while (/\s/.test(source[index] ?? '') && index < source.length) index++
  }
  function value(depth = 0): PythonLiteral {
    if (depth > 32) throw new Error('Default literal nesting exceeds the supported depth.')
    space()
    const first = source[index]
    if (first === '"' || first === "'") {
      const quote = first
      index++
      let result = ''
      while (index < source.length) {
        const character = source[index++]
        if (character === quote) return result
        if (character !== '\\') {
          result += character
          continue
        }
        if (index >= source.length) throw new Error('Unterminated default string.')
        const escaped = source[index++]
        const escapes: Record<string, string> = {
          n: '\n',
          r: '\r',
          t: '\t',
          b: '\b',
          f: '\f',
          v: '\v',
          a: '\x07',
          '\\': '\\',
          "'": "'",
          '"': '"',
        }
        if (Object.hasOwn(escapes, escaped)) {
          result += escapes[escaped]
          continue
        }
        if (escaped === '\n') continue
        const digits = escaped === 'x' ? 2 : escaped === 'u' ? 4 : escaped === 'U' ? 8 : 0
        if (digits) {
          const hex = source.slice(index, index + digits)
          if (hex.length !== digits || !/^[a-f0-9]+$/i.test(hex))
            throw new Error('Invalid string escape.')
          const point = Number.parseInt(hex, 16)
          if (point > 0x10ffff) throw new Error('Invalid Unicode code point.')
          result += String.fromCodePoint(point)
          index += digits
          continue
        }
        if (/[0-7]/.test(escaped)) {
          let octal = escaped
          while (octal.length < 3 && /[0-7]/.test(source[index] ?? '!')) octal += source[index++]
          result += String.fromCharCode(Number.parseInt(octal, 8))
          continue
        }
        result += '\\' + escaped
      }
      throw new Error('Unterminated default string.')
    }
    if (first === '[' || first === '(') {
      const close = first === '[' ? ']' : ')'
      index++
      const result: PythonLiteral[] = []
      space()
      if (source[index] === close) {
        index++
        return result
      }
      for (;;) {
        result.push(value(depth + 1))
        space()
        if (source[index] === close) {
          index++
          return first === '(' && result.length === 1 ? result[0] : result
        }
        if (source[index++] !== ',') throw new Error('Invalid default collection.')
        space()
        if (source[index] === close) {
          index++
          return result
        }
      }
    }
    if (first === '{') {
      index++
      const result: { [key: string]: PythonLiteral } = Object.create(null)
      space()
      if (source[index] === '}') {
        index++
        return result
      }
      for (;;) {
        const key = value(depth + 1)
        if (typeof key !== 'string') throw new Error('Default map keys must be text.')
        space()
        if (source[index++] !== ':') throw new Error('Invalid default map.')
        if (Object.hasOwn(result, key)) throw new Error('Duplicate default map key.')
        result[key] = value(depth + 1)
        space()
        if (source[index] === '}') {
          index++
          return result
        }
        if (source[index++] !== ',') throw new Error('Invalid default map.')
        space()
        if (source[index] === '}') {
          index++
          return result
        }
      }
    }
    const rest = source.slice(index)
    const keyword = /^(None|True|False)\b/.exec(rest)
    if (keyword) {
      index += keyword[0].length
      return keyword[0] === 'None' ? null : keyword[0] === 'True'
    }
    const number =
      /^[+-]?(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.[\d_]+)(?:[eE][+-]?\d[\d_]*)?)/.exec(
        rest
      )
    if (!number)
      throw new Error(
        'This default requires an explicit value; executable expressions are not evaluated.'
      )
    index += number[0].length
    const text = number[0].replaceAll('_', '')
    if (/[.eE]/.test(text) && !/^[-+]?0[xX]/.test(text)) {
      const parsed = Number(text)
      if (!Number.isFinite(parsed)) throw new Error('Default number is not finite.')
      return parsed
    }
    const sign = text.startsWith('-') ? -1n : 1n
    return sign * BigInt(text.replace(/^[-+]/, ''))
  }
  const parsed = value()
  space()
  if (index !== source.length) throw new Error('The default is not a supported literal.')
  return parsed
}
export function literalJson(value: PythonLiteral): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'bigint'
      ? item >= BigInt(Number.MIN_SAFE_INTEGER) && item <= BigInt(Number.MAX_SAFE_INTEGER)
        ? Number(item)
        : item.toString()
      : item
  )
}
