import { isCapability } from './registered'

/** Fragment capabilities live only in the mounted review, never web storage. */
export function takeReviewCapability(href: string): { token: string | null; cleanUrl: string; present: boolean } {
  const url = new URL(href)
  const fragment = new URLSearchParams(url.hash.slice(1))
  const tokens = fragment.getAll('review')
  if (tokens.length === 0) return { token: null, present: false, cleanUrl: url.pathname + url.search + url.hash }
  fragment.delete('review')
  url.hash = fragment.toString()
  return { token: tokens.length === 1 && isCapability(tokens[0]) ? tokens[0] : null,
    cleanUrl: url.pathname + url.search + url.hash, present: true }
}
