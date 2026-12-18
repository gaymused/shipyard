import Link from 'next/link'
import type { ReactNode } from 'react'
import BrandMark from '@/components/brand/BrandMark'
import { PUBLIC_PRODUCTS } from '@/lib/product-pages'
import './experience.css'

const developerPaths = ['/sdk', '/testnet']
const developerProducts = PUBLIC_PRODUCTS.filter(item => developerPaths.includes(item.path))
const infrastructureProducts = PUBLIC_PRODUCTS.filter(item => !developerPaths.includes(item.path))

export default function ProductFrame({ product, children }: { product: string; children: ReactNode }) {
  return (
    <div className="px-product">
      <a className="px-skip" href="#product-content">Skip to content</a>
      <header className="px-header">
        <Link href="/" className="px-brand" aria-label="Shipyard home"><BrandMark />Shipyard<span>/ {product}</span></Link>
        <nav aria-label="Product resources">
          <Link href="/help">Documentation</Link>
          <a href="https://github.com/gaymused/shipyard">GitHub ↗</a>
          <Link className="px-button px-button-small" href="/dashboard">Open app ↗</Link>
        </nav>
      </header>
      <main id="product-content" tabIndex={-1}>{children}</main>
      <section className="px-closing">
        <BrandMark />
        <h2>Build on GenLayer with Shipyard</h2>
        <p>Find your environment and see what is ready to use.</p>
        <Link href="/networks" className="px-button">Explore networks <span aria-hidden="true">↗</span></Link>
        <Link href="/testnet" className="px-button px-button-secondary">View readiness</Link>
      </section>
      <footer className="px-footer">
        <div className="px-footer-brand">
          <Link href="/" className="px-brand"><BrandMark />Shipyard</Link>
          <p>Infrastructure for intelligent applications.</p>
        </div>
        <nav aria-label="Product footer">
          <p>Infrastructure</p>
          {infrastructureProducts.map(item => <Link key={item.path} href={item.path}>{item.label}</Link>)}
        </nav>
        <nav aria-label="Developer footer">
          <p>Developers</p>
          <Link href="/help">Documentation</Link>
          {developerProducts.map(item => <Link key={item.path} href={item.path}>{item.label}</Link>)}
          <a href="https://github.com/gaymused/shipyard">Source code ↗</a>
        </nav>
        <nav aria-label="Service footer">
          <p>Service</p>
          <Link href="/status">Service status</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
        <div className="px-footer-caption">Built for GenLayer. Independently developed.</div>
      </footer>
    </div>
  )
}

export function ProductCode({ title, children }: { title: string; children: ReactNode }) {
  return <div className="px-code"><div className="px-code-bar"><span><i /><i /><i /></span><span>{title}</span><span>TypeScript</span></div><pre><code>{children}</code></pre></div>
}

export function ProductSection({ kicker, title, children, id }: { kicker: string; title: string; children: ReactNode; id?: string }) {
  return <section className="px-section" id={id}><div className="px-section-head"><p className="px-kicker">{kicker}</p><h2>{title}</h2></div>{children}</section>
}
