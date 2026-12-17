import Link from 'next/link'
import { PUBLIC_PRODUCTS } from '@/lib/product-pages'
import BrandMark from '@/components/brand/BrandMark'
import AppearanceControl from '@/components/ui/AppearanceControl'
import type { ReactNode } from 'react'

export default function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <div className="sy-public-frame">
      <a className="sy-skip" href="#public-content">
        Skip to content
      </a>
      <header className="sy-shell-header">
        <Link className="sy-brand" href="/" aria-label="Shipyard home">
          <BrandMark className="sy-brand-mark" />
          Shipyard
        </Link>
        <div className="sy-shell-tools">
          <AppearanceControl />
          <Link className="sy-button sy-button-secondary" href="/dashboard">
            Open Shipyard ↗
          </Link>
        </div>
      </header>
      <nav className="sy-public-navigation" aria-label="Information">
        <Link href="/help">Help</Link>
        <Link href="/status">Status</Link>
        <Link href="/blog">Journal</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/skills">Agent integration</Link>
      </nav>
      <div id="public-content">{children}</div>
      <footer className="sy-public-footer">
        <p>Shipyard · Applications on GenLayer</p>
        <nav aria-label="Footer">
          <Link href="/">Home</Link>
          {PUBLIC_PRODUCTS.map(product => <Link key={product.path} href={product.path}>{product.label}</Link>)}
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="https://github.com/gaymused/shipyard" target="_blank" rel="noreferrer">
            Source ↗
          </a>
        </nav>
      </footer>
    </div>
  )
}
