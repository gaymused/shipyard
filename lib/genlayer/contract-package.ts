import { RUNNER_MANIFESTS } from './runners'

export const MAX_PACKAGE_BYTES = 524_288
export const MAX_PACKAGE_FILES = 64
export const MAX_PACKAGE_FILE_BYTES = 262_144
export const PACKAGE_ENTRY = 'contract/__init__.py'
export const PACKAGE_RUNNER = `py-genlayer-multi:${RUNNER_MANIFESTS['executor-0.4'].multi}`
export type PackageFile = { path: string; bytes: Uint8Array }
export type ContractPackage = {
  bytes: Uint8Array
  files: PackageFile[]
  entrySource: string
  runner: string
}

const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  return crc >>> 0
})
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function validPath(path: string): boolean {
  return (
    path.length > 0 &&
    path.length <= 180 &&
    /^[\x20-\x7e]+$/.test(path) &&
    !path.includes('\\') &&
    !path.startsWith('/') &&
    !path.split('/').some((part) => !part || part === '.' || part === '..')
  )
}
function checkFiles(files: PackageFile[]): string {
  if (!files.length || files.length > MAX_PACKAGE_FILES)
    throw new Error('A package supports 1 to 64 files.')
  const names = new Set<string>()
  for (const file of files) {
    if (!validPath(file.path) || names.has(file.path))
      throw new Error(
        'Package paths must be unique, relative printable ASCII names without empty or traversal segments.'
      )
    if (file.bytes.byteLength > MAX_PACKAGE_FILE_BYTES)
      throw new Error('Each package file must be at most 256 KiB.')
    if (
      file.path !== 'runner.json' &&
      (!file.path.startsWith('contract/') || !/\.(?:py|json|txt|md)$/.test(file.path))
    )
      throw new Error('Use runner.json and UTF-8 Python or text files under contract/.')
    decoder.decode(file.bytes)
    names.add(file.path)
  }
  for (const path of names) {
    const parts = path.split('/')
    for (let i = 1; i < parts.length; i++)
      if (names.has(parts.slice(0, i).join('/')))
        throw new Error('A package file cannot also be a directory.')
  }
  const manifest = files.find((file) => file.path === 'runner.json')
  const entry = files.find((file) => file.path === PACKAGE_ENTRY)
  if (!manifest || !entry)
    throw new Error('The package requires runner.json and contract/__init__.py.')
  if (manifest.bytes.byteLength > 1024)
    throw new Error('The package runner manifest exceeds 1 KiB.')
  const value: unknown = JSON.parse(decoder.decode(manifest.bytes))
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== 1 ||
    !Object.hasOwn(value, 'Depends') ||
    (value as { Depends: unknown }).Depends !== PACKAGE_RUNNER
  )
    throw new Error(
      'Use the pinned executor 0.4 py-genlayer-multi dependency as the only runner action.'
    )
  return decoder.decode(entry.bytes)
}

/** Validate the executor 0.4 canonical STORE-only ZIP layout before any RPC call.
 * No extraction, decompression, filesystem access, or source execution occurs.
 */
export function inspectContractPackage(input: Uint8Array): ContractPackage {
  if (input.byteLength < 22 || input.byteLength > MAX_PACKAGE_BYTES)
    throw new Error('A package must be a ZIP no larger than 512 KiB.')
  const bytes = Uint8Array.from(input),
    view = new DataView(bytes.buffer)
  const range = (offset: number, length: number) => {
    if (offset < 0 || offset + length > bytes.length)
      throw new Error('The package ZIP is truncated or has invalid offsets.')
  }
  const u16 = (offset: number) => {
    range(offset, 2)
    return view.getUint16(offset, true)
  }
  const u32 = (offset: number) => {
    range(offset, 4)
    return view.getUint32(offset, true)
  }
  const end = bytes.length - 22
  if (
    u32(end) !== 0x06054b50 ||
    u16(end + 4) !== 0 ||
    u16(end + 6) !== 0 ||
    u16(end + 8) !== u16(end + 10) ||
    u16(end + 20) !== 0
  )
    throw new Error('Use a single-disk ZIP without comments or ZIP64 records.')
  const count = u16(end + 10),
    directory = u32(end + 16)
  if (!count || count > MAX_PACKAGE_FILES || directory + u32(end + 12) !== end)
    throw new Error('The ZIP directory or file count is unsupported.')
  const files: PackageFile[] = []
  let cursor = directory,
    local = 0
  for (let index = 0; index < count; index++) {
    range(cursor, 46)
    const size = u32(cursor + 24),
      nameLength = u16(cursor + 28),
      extra = u16(cursor + 30),
      comment = u16(cursor + 32),
      attributes = u32(cursor + 38)
    if (
      u32(cursor) !== 0x02014b50 ||
      u16(cursor + 6) !== 20 ||
      u16(cursor + 8) !== 0 ||
      u16(cursor + 10) !== 0 ||
      u32(cursor + 20) !== size ||
      size > MAX_PACKAGE_FILE_BYTES ||
      extra ||
      comment ||
      u16(cursor + 34) !== 0 ||
      u16(cursor + 36) !== 0 ||
      (attributes & 0xffff) !== 0 ||
      ![0, 0x8000].includes((attributes >>> 16) & 0xf000)
    )
      throw new Error(
        'Use regular uncompressed ZIP entries without flags, extras, comments, or links.'
      )
    range(cursor + 46, nameLength)
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength)
    const path = decoder.decode(nameBytes)
    if (!validPath(path)) throw new Error('The ZIP contains an unsupported file path.')
    if (u32(cursor + 42) !== local)
      throw new Error('ZIP local entries must tile the archive in directory order.')
    range(local, 30)
    if (
      u32(local) !== 0x04034b50 ||
      u16(local + 4) !== 20 ||
      u16(local + 6) !== 0 ||
      u16(local + 8) !== 0 ||
      u16(local + 10) !== u16(cursor + 12) ||
      u16(local + 12) !== u16(cursor + 14) ||
      u32(local + 14) !== u32(cursor + 16) ||
      u32(local + 18) !== size ||
      u32(local + 22) !== size ||
      u16(local + 26) !== nameLength ||
      u16(local + 28) !== 0
    )
      throw new Error('The ZIP local and central metadata disagree.')
    range(local + 30, nameLength + size)
    const localName = bytes.subarray(local + 30, local + 30 + nameLength)
    if (!nameBytes.every((byte, i) => byte === localName[i]))
      throw new Error('The ZIP contains conflicting file names.')
    const data = bytes.slice(local + 30 + nameLength, local + 30 + nameLength + size)
    if (crc32(data) !== u32(cursor + 16)) throw new Error('The ZIP file checksum is invalid.')
    local += 30 + nameLength + size
    if (local > directory) throw new Error('ZIP file data overlaps the directory.')
    files.push({ path, bytes: data })
    cursor += 46 + nameLength
  }
  if (local !== directory || cursor !== end)
    throw new Error('The ZIP contains unaccounted data or directory entries.')
  return { bytes, files, entrySource: checkFiles(files), runner: PACKAGE_RUNNER }
}

/** Build a deterministic canonical archive from owned source bytes. */
export function buildContractPackage(input: PackageFile[]): Uint8Array {
  const files = input
    .map((file) => ({ path: file.path, bytes: Uint8Array.from(file.bytes) }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  checkFiles(files)
  const names = files.map((file) => utf8.encode(file.path))
  const localSize = files.reduce(
    (size, file, i) => size + 30 + names[i].length + file.bytes.length,
    0
  )
  const directorySize = names.reduce((size, name) => size + 46 + name.length, 0)
  const total = localSize + directorySize + 22
  if (total > MAX_PACKAGE_BYTES) throw new Error('The complete package exceeds 512 KiB.')
  const bytes = new Uint8Array(total),
    view = new DataView(bytes.buffer)
  const w16 = (offset: number, value: number) => view.setUint16(offset, value, true)
  const w32 = (offset: number, value: number) => view.setUint32(offset, value, true)
  let local = 0,
    directory = localSize
  files.forEach((file, i) => {
    const name = names[i],
      crc = crc32(file.bytes)
    w32(local, 0x04034b50)
    w16(local + 4, 20)
    w16(local + 12, 33)
    w32(local + 14, crc)
    w32(local + 18, file.bytes.length)
    w32(local + 22, file.bytes.length)
    w16(local + 26, name.length)
    bytes.set(name, local + 30)
    bytes.set(file.bytes, local + 30 + name.length)
    w32(directory, 0x02014b50)
    w16(directory + 4, 0x0314)
    w16(directory + 6, 20)
    w16(directory + 14, 33)
    w32(directory + 16, crc)
    w32(directory + 20, file.bytes.length)
    w32(directory + 24, file.bytes.length)
    w16(directory + 28, name.length)
    w32(directory + 38, 0x81a40000)
    w32(directory + 42, local)
    bytes.set(name, directory + 46)
    local += 30 + name.length + file.bytes.length
    directory += 46 + name.length
  })
  w32(directory, 0x06054b50)
  w16(directory + 8, files.length)
  w16(directory + 10, files.length)
  w32(directory + 12, directorySize)
  w32(directory + 16, localSize)
  inspectContractPackage(bytes)
  return bytes
}
