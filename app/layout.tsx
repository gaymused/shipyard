import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Suspense } from 'react'
import { Toaster } from 'react-hot-toast'
import { ThemeProvider } from '@/components/providers/ThemeProvider'
import { THEME_BOOTSTRAP } from '@/lib/appearance-bootstrap'
import { TYPOGRAPHY_BOOTSTRAP } from '@/lib/typography'
import { TypographyProvider } from '@/components/providers/TypographyProvider'
import { AnalyticsPageView } from '@/components/providers/AnalyticsPageView'
import { ApplicationBoundary } from '@/components/providers/ApplicationBoundary'
import {
  absoluteUrl,
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  SITE_NAME,
  SITE_URL,
  SOCIAL_IMAGE_PATH
} from '@/lib/metadata/site'
import './globals.css'
import './design-tokens.css'
import '@/components/landing/reference/reference.css'
import './product-design.css'
import './typography.css'

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: absoluteUrl('/icon.svg'),
      sameAs: ['https://github.com/gaymused/shipyard'],
      description: DEFAULT_DESCRIPTION
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      description: DEFAULT_DESCRIPTION,
      publisher: { '@id': `${SITE_URL}/#organization` },
      inLanguage: 'en'
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#webapplication`,
      name: 'Shipyard',
      url: SITE_URL,
      description:
        'Discover and use GenLayer applications, save deployments, publish reviewed releases, and manage recorded operations.',
      applicationCategory: 'ProductivityApplication',
      operatingSystem: 'Any',
      browserRequirements:
        'Requires a modern browser; wallet features require a compatible browser wallet.',
      isPartOf: { '@id': `${SITE_URL}/#website` },
      publisher: { '@id': `${SITE_URL}/#organization` },
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      featureList: [
        'Discovery with publisher categories and maintenance status',
        'Reviewed application actions and wallet fee review',
        'Private saved deployments, collections, and alerts',
        'Private publisher workspaces and immutable source-bound releases',
        'Intelligent Contract deployment and qualified template examples',
        'Recorded transaction outcomes, decision receipts, and recovery guidance',
        'Private community reports and publisher replies',
        'Registered agent handoff bound to a consensus environment'
      ]
    }
  ]
}

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: {
    default: DEFAULT_TITLE,
    template: '%s: Shipyard'
  },
  description: DEFAULT_DESCRIPTION,
  keywords: [
    'GenLayer',
    'Intelligent Contracts',
    'smart contract deployment',
    'Web3',
    'Python smart contracts',
    'testnet deployment'
  ],
  authors: [
    {
      name: 'Shipyard contributors',
      url: 'https://github.com/gaymused/shipyard/graphs/contributors'
    }
  ],
  creator: 'Shipyard contributors',
  publisher: SITE_NAME,
  category: 'Productivity',
  referrer: 'strict-origin-when-cross-origin',
  formatDetection: {
    telephone: false,
    address: false,
    email: false
  },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    shortcut: ['/icon.svg']
  },
  alternates: {
    types: {
      'application/rss+xml': absoluteUrl('/feed.xml')
    }
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1
    }
  },
  verification: process.env.GOOGLE_SITE_VERIFICATION
    ? { google: process.env.GOOGLE_SITE_VERIFICATION }
    : undefined,
  openGraph: {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: SITE_URL,
    type: 'website',
    siteName: SITE_NAME,
    locale: 'en_US',
    images: [
      {
        url: absoluteUrl(SOCIAL_IMAGE_PATH),
        width: 1200,
        height: 630,
        alt: 'Shipyard: GenLayer Intelligent Contract deployment'
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [absoluteUrl(SOCIAL_IMAGE_PATH)]
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookie = (await headers()).get('cookie')
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script id="shipyard-appearance" dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP + ';' + TYPOGRAPHY_BOOTSTRAP }} />
      </head>
      <body className="min-h-screen antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <ThemeProvider>
          <TypographyProvider>
            <Suspense>
              <AnalyticsPageView />
            </Suspense>
            <ApplicationBoundary cookie={cookie}>{children}</ApplicationBoundary>

            <Toaster
              position="bottom-center"
              toastOptions={{
                style: {
                  background: 'var(--sy-surface)',
                  color: 'var(--sy-text)',
                  border: '1px solid var(--sy-line)',
                  fontFamily: 'var(--sy-font)',
                  fontSize: 'calc(13px * var(--sy-text-scale, 1))'
                },
                success: {
                  iconTheme: { primary: 'var(--sy-text)', secondary: 'var(--sy-bg)' }
                },
                error: {
                  iconTheme: { primary: 'var(--sy-signal)', secondary: 'var(--sy-bg)' }
                }
              }}
            />
          </TypographyProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
