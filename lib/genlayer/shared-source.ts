// Bounded decoder for the LZ-String URI format used by existing Shipyard links.
// Adapted from LZ-String, Copyright (c) 2013 Pieroxy, MIT licensed.
// See THIRD_PARTY_NOTICES.md. Source is data and is never evaluated here.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-'
const MAX_SOURCE_BYTES = 131_072
export function decodeSharedSource(encoded: string): string | null {
  if (!encoded || encoded.length > 65_536) return null
  const input = encoded.replace(/ /g, '+')
  if ([...input].some((character) => !alphabet.includes(character))) return null
  let cursor = 0,
    position = 32
  const bits = (count: number) => {
    let value = 0
    for (let index = 0; index < count; index++) {
      if (cursor >= input.length) throw new Error('Incomplete shared source.')
      if (alphabet.indexOf(input[cursor]) & position) value += 2 ** index
      position >>= 1
      if (position === 0) {
        cursor++
        position = 32
      }
    }
    return value
  }
  try {
    const first = bits(2)
    if (first === 2) return ''
    if (first !== 0 && first !== 1) return null
    let previous = String.fromCharCode(bits(first === 0 ? 8 : 16))
    const dictionary: Array<string | undefined> = [undefined, undefined, undefined, previous]
    const result = [previous]
    const encoder = new TextEncoder()
    let size = encoder.encode(previous).length,
      dictionarySize = 4,
      enlargeIn = 4,
      width = 3
    for (;;) {
      let code = bits(width)
      if (code === 2) return result.join('')
      if (code === 0 || code === 1) {
        dictionary[dictionarySize++] = String.fromCharCode(bits(code === 0 ? 8 : 16))
        code = dictionarySize - 1
        enlargeIn--
      }
      if (enlargeIn === 0) {
        enlargeIn = 2 ** width
        width++
      }
      const entry = dictionary[code] ?? (code === dictionarySize ? previous + previous[0] : null)
      if (entry === null) return null
      size += encoder.encode(entry).length
      if (size > MAX_SOURCE_BYTES) return null
      result.push(entry)
      dictionary[dictionarySize++] = previous + entry[0]
      enlargeIn--
      previous = entry
      if (enlargeIn === 0) {
        enlargeIn = 2 ** width
        width++
      }
    }
  } catch {
    return null
  }
}
