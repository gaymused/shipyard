import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Shipyard: Applications on GenLayer',
    short_name: 'Shipyard',
    description:
      'Discover GenLayer contracts, review actions, and follow transaction outcomes.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#f2f0e9',
    theme_color: '#f2f0e9',
    lang: 'en',
    categories: ['developer', 'productivity', 'utilities'],
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  }
}
