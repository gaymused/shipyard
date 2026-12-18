import Link from 'next/link'
import type { ReactNode } from 'react'
import BrandMark from '@/components/brand/BrandMark'
import { PUBLIC_PRODUCTS } from '@/lib/product-pages'
import './experience.css'

export default function ProductFrame({ product, children }: {
  product: string; children: ReactNode
}) {
  return <div className="px-product">
    <a className="px-skip" href="#product-content">Skip to content</a>
    <header className="px-header"><Link href="/" className="px-brand" aria-label="Shipyard home"><BrandMark />Shipyard<span>/ {product}</span></Link><nav aria-label="Product resources"><Link href="/help">Documentation</Link><a href="https://github.com/gaymused/shipyard">GitHub ↗</a><Link className="px-button px-button-small" href="/dashboard">Open app ↗</Link></nav></header>
    <main id="product-content" tabIndex={-1}>{children}</main>
    <section className="px-closing"><BrandMark /><p className="px-kicker">Build with clarity</p><h2>Every capability.<br />An explicit boundary.</h2><p>Explore GenLayer infrastructure with the evidence in view.</p><Link href="/networks" className="px-button">Explore networks <span>↗</span></Link><Link href="/testnet" className="px-button px-button-secondary">Readiness & release limits</Link></section>
    <footer className="px-footer"><div><Link href="/" className="px-brand"><BrandMark />Shipyard</Link><p>Infrastructure for<br />intelligent applications.</p><small>Built for GenLayer. Independently developed.</small></div><nav aria-label="Product footer"><p>Explore the platform</p>{PUBLIC_PRODUCTS.map(item => <Link key={item.path} href={item.path}>{item.label}</Link>)}</nav><nav aria-label="Developer footer"><p>For developers</p><Link href="/help">Documentation</Link><a href="https://github.com/gaymused/shipyard">Source code ↗</a><Link href="/status">Service status</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav><div className="px-footer-note"><span className="px-dot" />Read-only tools available<p>Execution availability is qualified separately for each capability.</p></div></footer>
  </div>
}

export function ProductCode({ title, children }: { title: string; children: ReactNode }) {
  return <div className="px-code"><div className="px-code-bar"><span><i /><i /><i /></span><span>{title}</span><span>TypeScript</span></div><pre><code>{children}</code></pre></div>
}

export function ProductSection({ kicker, title, children, id }: { kicker: string; title: string; children: ReactNode; id?: string }) {
  return <section className="px-section" id={id}><div className="px-section-head"><p className="px-kicker">{kicker}</p><h2>{title}</h2></div>{children}</section>
}
