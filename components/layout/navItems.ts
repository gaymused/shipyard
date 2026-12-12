import {
  Rocket,
  LayoutTemplate,
  GitCompare,
  Database,
  History,
  UserRound,
  LayoutDashboard,
  Settings,
  FolderKanban,
  Bookmark
} from 'lucide-react'

// Shared navigation config used by both the desktop Sidebar and the mobile
// BottomNav so the two can never drift out of sync.
//
// `isNew` shows a "New" badge until the user visits that route; dismissal is
// persisted in localStorage under `${NEW_SEEN_PREFIX}${href}`.
export const NEW_SEEN_PREFIX = 'shipyard:nav-new-seen:'

export const NAV_ITEMS = [
  { href: '/saved', label: 'Saved', Icon: Bookmark, group: 'Explore', soon: false, isNew: true },
  {
    href: '/dashboard',
    label: 'Overview',
    Icon: LayoutDashboard,
    group: 'Explore',
    soon: false,
    isNew: false
  },
  {
    href: '/workspaces',
    label: 'Workspaces',
    Icon: FolderKanban,
    group: 'Build',
    soon: false,
    isNew: true
  },
  { href: '/deploy', label: 'Deploy', Icon: Rocket, group: 'Build', soon: false, isNew: false },
  {
    href: '/templates',
    label: 'Templates',
    Icon: LayoutTemplate,
    group: 'Build',
    soon: false,
    isNew: false
  },
  {
    href: '/compare',
    label: 'Compare',
    Icon: GitCompare,
    group: 'Build',
    soon: false,
    isNew: false
  },
  {
    href: '/registry',
    label: 'Registry',
    Icon: Database,
    group: 'Explore',
    soon: false,
    isNew: true
  },
  {
    href: '/builders',
    label: 'Deployers',
    Icon: UserRound,
    group: 'Explore',
    soon: false,
    isNew: false
  },
  {
    href: '/history',
    label: 'History',
    Icon: History,
    group: 'Explore',
    soon: false,
    isNew: false
  },
  {
    href: '/settings',
    label: 'Settings',
    Icon: Settings,
    group: 'Explore',
    soon: false,
    isNew: false
  }
] as const
