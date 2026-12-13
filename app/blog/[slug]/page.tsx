import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  BLOG_POSTS,
  getBlogPost,
  getBlogExample,
  getContextualSiteNexisLinks,
  getRelatedBlogPosts,
  type BlogPillar,
} from '@/lib/blog/posts'
import { absoluteUrl, createPageMetadata, SITE_NAME } from '@/lib/metadata/site'

interface BlogPostPageProps {
  params: Promise<{ slug: string }>
}

const PILLAR_CONTEXT: Record<BlogPillar, string[]> = {
  'Intelligent Contracts': [
    'An Intelligent Contract keeps blockchain state deterministic. It contains variable AI and web work inside controlled non-deterministic blocks.',
    'The contract must define how validators assess a proposed result. This rule is part of the application design, not an optional implementation detail.',
  ],
  'AI and Blockchain': [
    'AI output can vary between executions. A blockchain cannot treat this output like a fixed arithmetic result.',
    'GenLayer separates proposal, validation, acceptance, appeal, and finality. This separation makes variable decisions compatible with shared contract state.',
  ],
  'Trust and Verification': [
    'Trust requires evidence, a validation rule, a visible state, and a method for disagreement. Agreement alone is not sufficient.',
    'A trustworthy application states what it measured and what it inferred. It also states when evidence is incomplete or unavailable.',
  ],
  'Developer Guides': [
    'A safe implementation starts with a narrow decision and a testable output contract. The prompt comes after these requirements.',
    'Developers must test source failure, malformed output, validator disagreement, and delayed finality. The successful path is only one test case.',
  ],
  'The Intelligent Internet': [
    'Software agents need stable interfaces, bounded authority, structured results, and verifiable state. A visual interface does not provide these controls.',
    'Public machine-readable information helps an agent discover a service. Contract rules then control what the agent can do with that service.',
  ],
}

const VERIFICATION_STEPS = [
  'State the decision in one sentence. Identify the person or system that uses the result.',
  'List each deterministic input, non-deterministic input, external source, and model dependency.',
  'Define the accepted output type, required fields, value limits, and failure states.',
  'Test correct input, malformed input, unavailable evidence, stale evidence, and conflicting evidence.',
  'Test validator agreement, validator disagreement, leader rotation, appeal, and finality where applicable.',
  'Confirm that no state change occurs before the contract obtains an acceptable result.',
  'Record the source, network, transaction state, and validation outcome for operational review.',
]

const REVIEW_QUESTIONS = [
  'Can fixed code complete this task without AI or web access?',
  'What evidence is necessary, and which source is authoritative for that evidence?',
  'What result must a validator reject?',
  'What does the application do when the result is partial or unavailable?',
  'Can a user distinguish an accepted result from a finalized result?',
  'What data must remain private?',
  'Which dependency can cause several validators to fail at the same time?',
]

const OPERATIONAL_CHECKS = [
  'Measure source, model, and network availability as separate signals.',
  'Measure response time for retrieval, model execution, validation, acceptance, and finality.',
  'Record rejected proposals, validator disagreement, leader rotation, and failed retries.',
  'Track source format changes and model configuration changes that can alter output.',
  'Review appeals and overturned results for weak criteria or missing evidence.',
  'Repeat the validation suite after a contract, prompt, source, model, or network change.',
]

const EVIDENCE_RECORD_FIELDS = [
  'Contract version and network identifier',
  'Transaction identifier and current transaction state',
  'Source identifier, retrieval time, and content version when available',
  'Model task, required output structure, and validation criteria',
  'Validator outcome, disagreement state, and appeal state',
  'Final application action and the authority that approved it',
]

export function generateStaticParams() {
  return BLOG_POSTS.map((post) => ({ slug: post.slug }))
}

export async function generateMetadata({ params }: BlogPostPageProps): Promise<Metadata> {
  const post = getBlogPost((await params).slug)
  if (!post) return {}

  const metadata = createPageMetadata({
    title: `${post.title} | Shipyard`,
    description: post.description,
    path: `/blog/${post.slug}`,
    absoluteTitle: true,
  })

  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      type: 'article',
      publishedTime: post.publishedAt,
      section: post.pillar,
    },
  }
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const post = getBlogPost((await params).slug)
  if (!post) notFound()

  const articleUrl = absoluteUrl(`/blog/${post.slug}`)
  const contextualLinks = getContextualSiteNexisLinks(post)
  const example = getBlogExample(post.slug)
  const relatedPosts = getRelatedBlogPosts(post)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: post.title,
    description: post.description,
    datePublished: post.publishedAt,
    dateModified: post.publishedAt,
    mainEntityOfPage: articleUrl,
    url: articleUrl,
    author: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: absoluteUrl('/'),
    },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: absoluteUrl('/'),
      logo: {
        '@type': 'ImageObject',
        url: absoluteUrl('/icon.svg'),
      },
    },
    articleSection: post.pillar,
  }

  return (
    <article className="sy-prose">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      <Link
        href="/blog"

      >
        <span aria-hidden="true" >
          ←
        </span>
        All guides
      </Link>

      <header >
        <p >
          {post.pillar}
        </p>
        <h1 >
          {post.title}
        </h1>
      </header>

      <p >{post.answer}</p>
      <p className="sy-caption">This guide explains design and implementation concepts. Examples do not establish availability on every network. Check <Link href="/status">current environment status</Link> and <Link href="/help">Shipyard documentation</Link> before using a workflow.</p>
      {contextualLinks.length > 0 && <p >
          For the AI retrieval context, read{' '}
          <a
            href={contextualLinks[0].href}
            target="_blank"
            rel="noopener noreferrer"

          >
            {contextualLinks[0].title}
          </a>
          . This resource explains how machines assess related public signals.
        </p>}

      <section  aria-labelledby="scope">
        <h2 id="scope" >
          Scope and decision boundary
        </h2>
        <div >
          {PILLAR_CONTEXT[post.pillar].map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          <p>
            This guide defines the technical controls for this subject. It does
            not treat a model response as proof.
          </p>
          <p>
            Start with the decision boundary. Identify the permitted inputs, the
            required output, and the state change that can follow validation.
          </p>
          <p>
            This subject also connects to{' '}
            <Link  href={`/blog/${relatedPosts[0].slug}`}>
              {relatedPosts[0].title}
            </Link>{' '}
            and{' '}
            <Link  href={`/blog/${relatedPosts[1].slug}`}>
              {relatedPosts[1].title}
            </Link>. Read those guides together when the decision crosses trust,
            retrieval, or execution boundaries.
          </p>
        </div>
      </section>

      <section  aria-labelledby="key-points">
        <h2 id="key-points" >
          What changes in practice
        </h2>
        <div >
          {post.keyPoints.map((point, index) => (
            <div key={point}>
              <p >{point}</p>
              <p >
                {index === 0
                  ? 'Treat this point as a design requirement. Record the input and the expected result before implementation.'
                  : index === 1
                    ? 'Connect this point to a visible contract state. A reviewer must be able to inspect the resulting behavior.'
                    : 'Test this point with normal, invalid, unavailable, and disputed inputs. Do not test only the successful path.'}
              </p>
            </div>
          ))}
        </div>
        {contextualLinks.length > 1 && <p >
          SiteNexis provides more context in{' '}
          <a
            href={contextualLinks[1].href}
            target="_blank"
            rel="noopener noreferrer"

          >
            {contextualLinks[1].title}
          </a>
          . Use this context to compare contract trust with content trust.
        </p>}
      </section>

      <section  aria-labelledby="design-guidance">
        <h2 id="design-guidance" >
          Implementation in practice
        </h2>
        <div >
          {post.guidance.map((item, index) => (
            <div key={item}>
              <p>{item}</p>
              <p >
                  Document the owner, input, output, failure response, and test
                  evidence for this control.
              </p>
            </div>
          ))}
        </div>
        {contextualLinks.length > 2 && <p >
          The guide{' '}
          <a
            href={contextualLinks[2].href}
            target="_blank"
            rel="noopener noreferrer"

          >
            {contextualLinks[2].title}
          </a>{' '}
          explains the related discovery layer. It connects application design
          to machine-readable evidence.
        </p>}
      </section>

      {example && (
        <section  aria-labelledby="example-scenario">
          <h2 id="example-scenario" >
            {example.title}
          </h2>
          <div >
            {example.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </div>
        </section>
      )}

      <section  aria-labelledby="verification-procedure">
        <h2 id="verification-procedure" >
          Verification procedure
        </h2>
        <p >
          Use this procedure before deployment. Keep the test evidence with the
          contract version and network configuration.
        </p>
        <ol >
          {VERIFICATION_STEPS.map((step, index) => (
            <li key={step} >
              <span >
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section  aria-labelledby="design-review">
        <h2 id="design-review" >
          Design review questions
        </h2>
        <p >
          A reviewer must answer these questions before the contract handles a
          high-impact decision.
        </p>
        <ul >
          {REVIEW_QUESTIONS.map((question) => (
            <li
              key={question}

            >
              {question}
            </li>
          ))}
        </ul>
      </section>

      <section  aria-labelledby="evidence-record">
        <h2 id="evidence-record" >
          Evidence record
        </h2>
        <p >
          Keep enough evidence to reproduce the application decision. Do not
          store private input in a public contract record.
        </p>
        <dl >
          {EVIDENCE_RECORD_FIELDS.map((field, index) => (
            <div key={field} >
              <dt >
                Field {index + 1}
              </dt>
              <dd >{field}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section  aria-labelledby="operations">
        <h2 id="operations" >
          Operational monitoring
        </h2>
        <p >
          Deployment is not the end of verification. Monitor the complete
          decision path and investigate changes in behavior.
        </p>
        <ul >
          {OPERATIONAL_CHECKS.map((check) => (
            <li key={check} >
              <span aria-hidden="true"  />
              <span>{check}</span>
            </li>
          ))}
        </ul>
      </section>

      <section  aria-labelledby="release-criteria">
        <h2 id="release-criteria" >
          Release criteria
        </h2>
        <div >
          <p>
            Release the contract only when the team can explain each input,
            validation rule, state change, failure response, and authority boundary.
          </p>
          <p>
            The test suite must include evidence failure and validator disagreement.
            A successful example does not prove safe behavior.
          </p>
          <p>
            The interface must show the correct transaction state. It must not
            describe an accepted result as final before the finality process ends.
          </p>
          <p>
            The operating team must have a response procedure for provider failure,
            source change, disputed results, and contract defects.
          </p>
        </div>
      </section>

      <section  aria-labelledby="limits">
        <h2 id="limits" >
          Limits
        </h2>
        <ul >
          {post.limits.map((limit) => (
            <li key={limit} >
              <span aria-hidden="true"  />
              <span>{limit}</span>
            </li>
          ))}
        </ul>
      </section>

      <section  aria-labelledby="primary-sources">
        <h2 id="primary-sources" >
          Primary GenLayer sources
        </h2>
        <ul >
          {post.sources.map((source, index) => (
            <li key={source.href} >
              {index === 0
                ? 'Use the official '
                : 'Compare the implementation with '}
              <a
                href={source.href}
                target="_blank"
                rel="noopener noreferrer"

              >
                {source.title}
              </a>
              {index === 0
                ? ' page as the primary protocol reference for this subject.'
                : ' before you select the final validation and failure rules.'}
            </li>
          ))}
        </ul>
        <p >
          Check the source pages again before production deployment. Protocol,
          network, and software requirements can change.
        </p>
      </section>
    </article>
  )
}
