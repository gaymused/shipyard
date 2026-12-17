'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import AppPage from '@/components/layout/AppPage'
import { Badge, Button, EmptyState, Field, Notice } from '@/components/ui/Foundation'
import { TEMPLATES } from '@/lib/genlayer/templates'
import { TEMPLATE_SOURCE_HASHES } from '@/lib/genlayer/template-sources.generated'
import { useDeployStore } from '@/hooks/useDeployStore'
import { parseContract } from '@/lib/genlayer/parser'
import type { ContractTemplate } from '@/types'
import { templateStatus } from '@/lib/genlayer/template-status'

function ExampleCard({ template }: { template: ContractTemplate }) {
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const hash = TEMPLATE_SOURCE_HASHES[template.id]
  const qualification = templateStatus(template.id)
  const useExample = () => {
    try {
      const outline = parseContract(template.source)
      const store = useDeployStore.getState()
      store.setContractSource(template.source)
      store.setParsedContract(outline)
      store.setRuntimeCheck(null)
      router.push('/deploy')
    } catch {
      setError('This example could not be prepared. Download the source for inspection.')
    }
  }
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([template.source], { type: 'text/x-python;charset=utf-8' })
    )
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${template.id}.py`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <article className="sy-panel sy-stack">
      <div>
        <div className="sy-card-kicker">
          <span>{template.category}</span>
          <Badge>{template.difficulty}</Badge>
        </div>
        <h2>{template.name}</h2>
        <p className="sy-page-description">{template.description}</p>
      </div>
      <div className="sy-method-tags">
        {template.tags
          .filter((tag) => !['official-example', 'gl.nondet', 'eq_principle'].includes(tag))
          .map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
      </div>
      <dl className="sy-card-facts">
        <div>
          <dt>Source version</dt>
          <dd title={hash}>{hash.slice(0, 14)}…</dd>
        </div>
        <div>
          <dt>Runtime</dt>
          <dd>Executor 0.4, pinned runner</dd>
        </div>
        <div>
          <dt>Historical schema observations</dt>
          <dd>
            {qualification &&
            Object.values(qualification.runtimeSchema).every(
              (item) => item.status === 'schema-checked'
            )
              ? 'Accepted on both hosted runtimes'
              : 'Not qualified for this source'}
          </dd>
        </div>
        <div>
          <dt>Historical constructor execution</dt>
          <dd>
            {qualification?.vmConstructor?.status === 'successful-finalized'
              ? qualification.vmConstructors?.['studio-dev']?.status === 'successful-finalized'
                ? 'Finalized successfully on both hosted runtimes'
                : 'Finalized successfully on Studionet'
              : 'Not qualified for this source'}
          </dd>
        </div>
        <div>
          <dt>Historical method behavior</dt>
          <dd>
            {qualification?.mockBehavior === 'passed-targeted-checks'
              ? 'Targeted host-mock checks passed'
              : 'Checks not recorded'}
            .{' '}
            {qualification?.vmMethods
              ? `${qualification.vmMethods.scenarios.length} live method scenarios passed on Studionet. `
              : ''}
            {qualification?.vmMethodsByNetwork?.['studio-dev']
              ? `${qualification.vmMethodsByNetwork['studio-dev'].scenarios.length} passed on Studio development preview. `
              : ''}
            Untested branches are not certified
          </dd>
        </div>
        <div>
          <dt>Historical fee observations</dt>
          <dd>
            {qualification?.feeEvidence
              ? `${qualification.feeEvidence.finalizedObservations} finalized Studionet observations. Partial profile with headroom; untested branches are not covered.`
              : 'No current-source profile recorded'}
          </dd>
        </div>
      </dl>
      <p className="sy-caption">
        Recorded observations are historical and do not qualify the current environment.
        Examples are starting points. Check the exact source on your selected runtime and test its
        permissions, failure paths, and fee requirements before use.
      </p>
      <div className="sy-inline-actions">
        <Button variant="secondary" onClick={useExample}>
          Prepare in Build
        </Button>
        <Button variant="quiet" onClick={download}>
          Download Python
        </Button>
        {qualification?.feeEvidence && (
          <a className="sy-button" href={qualification.feeEvidence.profileUrl} download>
            Download observed fee profile
          </a>
        )}
        <Button
          variant="quiet"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls={`example-source-${template.id}`}
        >
          {expanded ? 'Hide source' : 'Inspect source'}
        </Button>
      </div>
      {expanded && (
        <pre className="sy-source-preview" id={`example-source-${template.id}`}>
          <code>{template.source}</code>
        </pre>
      )}
      {error && (
        <Notice title="Example unavailable" error>
          {error}
        </Notice>
      )}
    </article>
  )
}

export default function ExampleLibrary() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const templates = useMemo(
    () =>
      TEMPLATES.filter(
        (template) =>
          (category === 'all' || template.category === category) &&
          [template.name, template.description, ...template.tags]
            .join(' ')
            .toLowerCase()
            .includes(query.toLowerCase())
      ),
    [query, category]
  )
  return (
    <AppPage
      eyebrow="BUILD / EXAMPLE LIBRARY"
      title={
        <>
          A useful <em>starting point.</em>
        </>
      }
      description="Inspect versioned Python examples, understand their limits, and prepare your own contract for the selected runtime."
    >
      <Notice title="Qualification is recorded per source version">
        Each example records its exact source version, hosted schema observations, and targeted
        mock-test status. Schema acceptance and mocks do not certify VM behavior, independent
        evidence validation, security, or fees. Financial demonstrations are explicitly labelled
        when they record bookkeeping rather than move funds.
      </Notice>
      <div className="sy-filter-bar">
        <Field
          label="Find an example"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name, purpose, or tag"
        />
        <div className="sy-field">
          <label htmlFor="example-category">Category</label>
          <select
            id="example-category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="all">All categories</option>
            {['example', 'utility', 'oracle', 'governance', 'defi'].map((value) => (
              <option key={value} value={value}>
                {value === 'defi'
                  ? 'Financial demonstrations'
                  : value[0].toUpperCase() + value.slice(1)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="sy-caption">
        Showing {templates.length} of {TEMPLATES.length} examples. Source hashes identify exact
        UTF-8 bytes.
      </p>
      {templates.length ? (
        <div className="sy-catalog-grid">
          {templates.map((template) => (
            <ExampleCard key={template.id} template={template} />
          ))}
        </div>
      ) : (
        <EmptyState title="No matching examples">
          Change the category or search terms to browse the library.
        </EmptyState>
      )}
    </AppPage>
  )
}
