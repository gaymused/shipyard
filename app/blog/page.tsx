import AppPage from '@/components/layout/AppPage'
import Link from 'next/link'
import { BLOG_PILLARS, BLOG_POSTS } from '@/lib/blog/posts'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({
  title: 'GenLayer Knowledge Center | Shipyard',
  description:
    'Technical guides about Intelligent Contracts, AI consensus, machine trust, verifiable decisions, and the intelligent internet.',
  path: '/blog',
  absoluteTitle: true,
})

export default function BlogPage(){return <AppPage eyebrow="JOURNAL / GUIDES" title={<>Understand the <em>decisions.</em></>} description="Read about Intelligent Contracts, evidence, consensus, and the choices behind dependable applications.">{BLOG_PILLARS.map(pillar=>{const posts=BLOG_POSTS.filter(post=>post.pillar===pillar);return posts.length?<section key={pillar} className="sy-journal-section" aria-labelledby={`pillar-${pillar.replace(/\s/g,'-')}`}><div className="sy-section-heading"><h2 id={`pillar-${pillar.replace(/\s/g,'-')}`}>{pillar}</h2><p className="sy-caption">{posts.length} guides</p></div><div className="sy-catalog-grid">{posts.map(post=><article className="sy-panel sy-stack" key={post.slug}><p className="sy-eyebrow">{post.pillar}</p><h3><Link href={`/blog/${post.slug}`}>{post.title}</Link></h3><p className="sy-page-description">{post.description}</p><Link className="sy-text-link" href={`/blog/${post.slug}`}>Read guide ↗</Link></article>)}</div></section>:null})}</AppPage>}
