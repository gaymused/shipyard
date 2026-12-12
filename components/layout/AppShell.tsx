'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { NAV_ITEMS } from './navItems'
import AppearanceControl from '@/components/ui/AppearanceControl'
import { ConnectButton } from '@/components/wallet/ConnectButton'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/'
  const standalone =
    pathname === '/' ||
    pathname.startsWith('/blog') ||
    pathname === '/privacy' ||
    pathname === '/terms'
  if (standalone) return <main id="app-main">{children}</main>
  const navigation = NAV_ITEMS.map((item) => ({
    ...item,
    label:
      item.href === '/registry'
        ? 'Discover'
        : item.href === '/history'
          ? 'Transactions'
          : item.label,
  }))
  return (
    <div className="sy-shell">
      <a className="sy-skip" href="#app-main">
        Skip to content
      </a>
      <header className="sy-shell-header">
        <Link className="sy-brand" href="/" aria-label="Shipyard home">
          <span className="sy-brand-mark" aria-hidden="true" />
          SHIPYARD
        </Link>
        <div className="sy-shell-tools">
          <AppearanceControl />
          <ConnectButton />
        </div>
      </header>
      <div className="sy-shell-body">
        <aside className="sy-shell-sidebar">
          <nav aria-label="Application">
            <p className="sy-eyebrow">EXPLORE</p>
            {navigation
              .filter((item) => item.group === 'Explore')
              .map((item) => (
                <Link
                  aria-current={pathname.startsWith(item.href) ? 'page' : undefined}
                  key={item.href}
                  href={item.href}
                >
                  {item.label}
                </Link>
              ))}
            <p className="sy-eyebrow">BUILD</p>
            {navigation
              .filter((item) => item.group === 'Build')
              .map((item) => (
                <Link
                  aria-current={pathname.startsWith(item.href) ? 'page' : undefined}
                  key={item.href}
                  href={item.href}
                >
                  {item.label}
                </Link>
              ))}
          </nav>
          <div className="sy-shell-foot">
            <Link href="/design-system">Design reference</Link>
            <a href="https://docs.genlayer.com" target="_blank" rel="noreferrer">
              GenLayer documentation ↗
            </a>
          </div>
        </aside>
        <main id="app-main" className="sy-shell-content">
          <details className="sy-mobile-navigation">
            <summary>Navigate Shipyard</summary>
            <nav aria-label="Mobile application">
              {navigation.map((item) => (
                <Link
                  key={item.href}
                  aria-current={pathname.startsWith(item.href) ? 'page' : undefined}
                  href={item.href}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </details>
          {children}
        </main>
      </div>
    </div>
  )
}
