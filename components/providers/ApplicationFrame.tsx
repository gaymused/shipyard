'use client'

import AppShell from '@/components/layout/AppShell'
import { SidebarProvider } from './SidebarContext'
import { Web3Provider } from './Web3Provider'
import { SiweAuthProvider } from './SiweAuthProvider'

export default function ApplicationFrame({
  children,
  cookie
}: {
  children: React.ReactNode
  cookie?: string | null
}) {
  return (
    <Web3Provider cookie={cookie}>
      <SiweAuthProvider>
        <SidebarProvider>
          <AppShell>{children}</AppShell>
        </SidebarProvider>
      </SiweAuthProvider>
    </Web3Provider>
  )
}
