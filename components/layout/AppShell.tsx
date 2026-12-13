'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import BrandMark from '@/components/brand/BrandMark'
import { usePathname } from 'next/navigation'
import { BookOpen, CircleHelp, Activity, PanelLeft, X, Settings, ChevronRight, BarChart3 } from 'lucide-react'
import { NAV_ITEMS } from './navItems'
import AppearanceControl from '@/components/ui/AppearanceControl'
import { ConnectButton } from '@/components/wallet/ConnectButton'

const groups = [
  { title: 'Workspace', paths: ['/dashboard', '/registry', '/saved', '/history'] },
  { title: 'Build', paths: ['/workspaces', '/deploy', '/templates', '/compare', '/builders'] },
]
const resources = [
  { href: '/admin', label: 'Analytics', Icon: BarChart3 },
  { href: '/help', label: 'Help and documentation', Icon: CircleHelp },
  { href: '/status', label: 'Environment status', Icon: Activity },
  { href: '/settings', label: 'Settings', Icon: Settings },
  { href: '/skills', label: 'Agent integration', Icon: BookOpen },
]
const navigation = NAV_ITEMS.map(item => ({ ...item, label: item.href === '/registry' ? 'Discover' : item.href === '/history' ? 'Transactions' : item.href === '/builders' ? 'Builders' : item.label }))

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/'
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`)
  const current = [...navigation, ...resources].find(item => active(item.href))?.label ?? (pathname.startsWith('/interact/') ? 'Contract' : 'Shipyard')

  useEffect(() => { try { setCollapsed(localStorage.getItem('shipyard:sidebar-collapsed') === 'true') } catch { /* Storage is optional. */ } }, [])
  useEffect(() => { setMobileOpen(false) }, [pathname])
  useEffect(() => {
    if (!mobileOpen) { dialog.current?.close(); return }
    dialog.current?.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const media = matchMedia('(min-width: 1024px)')
    const closeOnDesktop = () => { if (media.matches) setMobileOpen(false) }
    media.addEventListener('change', closeOnDesktop)
    return () => { document.body.style.overflow = previous; media.removeEventListener('change', closeOnDesktop) }
  }, [mobileOpen])
  function toggleSidebar() {
    const value = !collapsed
    setCollapsed(value)
    try { localStorage.setItem('shipyard:sidebar-collapsed', String(value)) } catch { /* Storage is optional. */ }
  }
  function links(mobile = false) {
    return <>
      <nav aria-label={mobile ? 'Mobile application' : 'Application'}>
        {groups.map(group => <div className="sy-nav-group" key={group.title}>
          <p className="sy-nav-label">{group.title}</p>
          {group.paths.map(path => navigation.find(item => item.href === path)!).map(({ href, label, Icon }) => (
            <Link key={href} href={href} title={!mobile && collapsed ? label : undefined} aria-label={label}
              aria-current={active(href) ? 'page' : undefined} onClick={() => setMobileOpen(false)}>
              <Icon size={16} strokeWidth={2} aria-hidden="true" /><span>{label}</span>
            </Link>
          ))}
        </div>)}
      </nav>
      <nav className="sy-shell-foot" aria-label={mobile ? 'Mobile resources' : 'Resources'}>
        {resources.map(({ href, label, Icon }) => <Link key={href} href={href} aria-label={label}
          title={!mobile && collapsed ? label : undefined} aria-current={active(href) ? 'page' : undefined} onClick={() => setMobileOpen(false)}>
          <Icon size={16} strokeWidth={2} aria-hidden="true" /><span>{label}</span>
        </Link>)}
      </nav>
    </>
  }
  return (
    <div className="sy-shell" data-sidebar-collapsed={collapsed}>
      <a className="sy-skip" href="#app-main">Skip to content</a>
      <header className="sy-shell-header">
        <Link className="sy-brand" href="/" aria-label="Shipyard home"><BrandMark className="sy-brand-mark" />Shipyard</Link>
        <div className="sy-shell-tools"><AppearanceControl /><ConnectButton /></div>
      </header>
      <div className="sy-shell-body">
        <aside className="sy-shell-sidebar">
          <button type="button" className="sy-sidebar-toggle" onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}>
            <PanelLeft size={18} aria-hidden="true" /><span>Navigation</span>
          </button>
          {links()}
        </aside>
        <div className="sy-shell-content">
          <div className="sy-mobile-bar">
            <button ref={trigger} type="button" aria-label="Open navigation" aria-expanded={mobileOpen} aria-controls="app-navigation" onClick={() => setMobileOpen(true)}><PanelLeft size={18} aria-hidden="true" /></button>
            <span className="sy-mobile-divider" /><span>{current}</span><ChevronRight size={14} aria-hidden="true" />
          </div>
          <main id="app-main" tabIndex={-1}>{children}</main>
        </div>
      </div>
      <dialog ref={dialog} id="app-navigation" className="sy-navigation-dialog" aria-labelledby="navigation-title"
        onCancel={() => setMobileOpen(false)} onClose={() => { setMobileOpen(false); trigger.current?.focus() }}
        onClick={event => { if (event.target === event.currentTarget) setMobileOpen(false) }}>
        <div className="sy-navigation-sheet">
          <div className="sy-navigation-heading"><h2 id="navigation-title">Shipyard</h2><button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={20} aria-hidden="true" /></button></div>
          {links(true)}
        </div>
      </dialog>
    </div>
  )
}
