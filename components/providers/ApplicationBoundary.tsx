'use client'

import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { isPublicProductPath } from '@/lib/product-pages'

const ApplicationFrame = dynamic(() => import('./ApplicationFrame'))

/** Public reading pages do not initialize wallets, signing, or application state.
 * The application frame persists across application routes and owns its config. */
export function ApplicationBoundary({
  children,
  cookie
}: {
  children: React.ReactNode
  cookie?: string | null
}) {
  const pathname = usePathname() ?? '/'
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return children
  // The product frame owns its own header, main landmark and footer.
  if (isPublicProductPath(pathname)) return children
  const standalone =
    pathname === '/' ||
    pathname === '/blog' ||
    pathname.startsWith('/blog/') ||
    pathname === '/privacy' ||
    pathname === '/terms' ||
    pathname === '/help' ||
    pathname === '/status'
  return standalone ? (
    <main id="app-main">{children}</main>
  ) : (
    <ApplicationFrame cookie={cookie}>{children}</ApplicationFrame>
  )
}
