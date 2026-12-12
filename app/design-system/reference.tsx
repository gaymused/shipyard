'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Field,
  Notice,
  Skeleton,
  Table,
  Tabs,
  Timeline,
} from '@/components/ui/Foundation'
import TransactionStudy from './TransactionStudy'

export default function DesignReference() {
  const [dialog, setDialog] = useState(false)
  const [notice, setNotice] = useState(false)
  return (
    <div className="sy-reference">
      <p className="sy-eyebrow">SHIPYARD / DESIGN FOUNDATION</p>
      <h1>
        A considered place
        <br />
        <em>to put intelligence to work.</em>
      </h1>
      <p className="sy-lead">
        The approved visual language, shared controls, and representative product states. Switch
        appearance in the header to inspect both themes.
      </p>
      <Notice title="Design fixtures">
        Examples on this page are illustrative. They do not represent published applications,
        balances, live transactions, or completed project features.
      </Notice>
      <section>
        <h2>Controls and feedback</h2>
        <div className="sy-control-row">
          <Button onClick={() => setDialog(true)}>Open review</Button>
          <Button variant="secondary" onClick={() => setNotice((value) => !value)}>
            Toggle notice
          </Button>
          <Button variant="quiet">Quiet action</Button>
          <Button disabled>Unavailable</Button>
        </div>
        {notice && (
          <Notice title="Preference preview">
            This message demonstrates an inline confirmation.
          </Notice>
        )}
        <div className="sy-reference-grid">
          <Field
            label="Application name"
            placeholder="Name your application"
            hint="A clear name helps people find and understand it."
          />
          <Field
            label="Contract address"
            defaultValue="0x123"
            error="Enter a complete 20-byte contract address."
          />
          <Field
            label="Unavailable field"
            value="Waiting for network qualification"
            disabled
            readOnly
          />
        </div>
        <div className="sy-control-row">
          <Badge>Preview</Badge>
          <Badge state="pending">Awaiting finality</Badge>
          <Badge state="success">Finalized</Badge>
          <Badge state="error">Execution failed</Badge>
        </div>
        <details className="sy-details">
          <summary>Technical details</summary>
          <p>
            Place source hashes, SDK versions, and raw receipt fields here when they help explain an
            outcome.
          </p>
        </details>
      </section>
      <section>
        <h2>Product screen studies</h2>
        <Tabs
          label="Product screen studies"
          items={[
            {
              id: 'discover',
              title: 'Discover',
              content: (
                <>
                  <div className="sy-section-heading">
                    <h3>Find an application</h3>
                    <Badge>Illustrative content</Badge>
                  </div>
                  <p>
                    Explain the task, environment, and available evidence before asking someone to
                    connect a wallet.
                  </p>
                  <Table
                    caption="Discovery study"
                    headings={['Application', 'Purpose', 'Availability']}
                    rows={[
                      [
                        <strong key="name">Decision workspace</strong>,
                        'Review a submitted question and follow its outcome.',
                        <Badge key="status">Design example</Badge>,
                      ],
                    ]}
                  />
                  <Link className="sy-text-link" href="/registry">
                    Open the current contract registry ↗
                  </Link>
                </>
              ),
            },
            {
              id: 'application',
              title: 'Application',
              content: (
                <>
                  <p className="sy-eyebrow">APPLICATION STUDY / ILLUSTRATIVE</p>
                  <h3>Understand the action before signing</h3>
                  <p>
                    Describe required input, publisher evidence, environment, protocol deposit, and
                    the expected result in plain language.
                  </p>
                  <Field label="Question" placeholder="What should this application evaluate?" />
                  <Notice title="Review before submission">
                    A deposit is a maximum protocol budget. A wallet signature and successful
                    execution are separate steps.
                  </Notice>
                  <Button disabled>Review action (design example)</Button>
                </>
              ),
            },
            {
              id: 'transaction',
              title: 'Transaction',
              content: (
                <>
                  <h3>Follow an action</h3>
                  <Badge state="pending">Illustrative pending state</Badge>
                  <Timeline
                    steps={[
                      {
                        title: 'Reviewed',
                        detail: 'Inputs and maximum deposit reviewed.',
                        state: 'complete',
                      },
                      {
                        title: 'Submitted',
                        detail: 'Transaction identity recorded for recovery.',
                        state: 'complete',
                      },
                      {
                        title: 'Decision recorded',
                        detail: 'The decision can still change before final settlement.',
                        state: 'current',
                      },
                      {
                        title: 'Finalized',
                        detail: 'Confirm execution success and available fee accounting.',
                        state: 'waiting',
                      },
                    ]}
                  />
                  <Notice title="Keep the transaction identity">
                    Refreshing a page should resume observation without asking for another
                    signature.
                  </Notice>
                  <Link className="sy-text-link" href="/history">
                    Open current transaction history ↗
                  </Link>
                </>
              ),
            },
            {
              id: 'project',
              title: 'Project',
              content: (
                <>
                  <h3>Maintain an application over time</h3>
                  <Notice title="Planned capability">
                    Projects, immutable releases, membership, and publishing are scheduled for Phase
                    8. This study does not create project records.
                  </Notice>
                  <Table
                    caption="Project structure study"
                    headings={['Record', 'Responsibility']}
                    rows={[
                      ['Application', 'Purpose, publisher, and supported actions'],
                      ['Release', 'Immutable source and compatibility manifest'],
                      ['Deployment', 'Release linked to a verified environment and contract'],
                      ['Transaction', 'One submitted action and its observed outcome'],
                    ]}
                  />
                </>
              ),
            },
          ]}
        />
      </section>
      <section>
        <h2>Loading, empty, and unavailable</h2>
        <div className="sy-reference-grid">
          <div className="sy-surface">
            <h3>Loading</h3>
            <Skeleton />
          </div>
          <EmptyState
            title="No saved applications"
            action={
              <Link className="sy-text-link" href="/registry">
                Browse recorded contracts ↗
              </Link>
            }
          >
            Explain how to reach the next useful step.
          </EmptyState>
          <Notice title="Environment unavailable" error>
            Required Intelligent Contract RPC capabilities have not been qualified. Reads or writes
            that depend on them remain unavailable.
          </Notice>
        </div>
      </section>
      <TransactionStudy />
      <Dialog open={dialog} onClose={() => setDialog(false)} title="Review an action">
        <p>
          This dialog demonstrates keyboard focus containment, Escape, and return to the trigger. No
          transaction will be submitted.
        </p>
        <dl className="sy-facts">
          <div>
            <dt>Protocol deposit</dt>
            <dd>Shown after live estimation</dd>
          </div>
          <div>
            <dt>Transferred value</dt>
            <dd>Reviewed separately</dd>
          </div>
          <div>
            <dt>Wallet gas</dt>
            <dd>Provided by the wallet</dd>
          </div>
        </dl>
      </Dialog>
    </div>
  )
}
