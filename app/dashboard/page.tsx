'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useConnection } from 'wagmi'
import AppPage from '@/components/layout/AppPage'
import { Badge, EmptyState } from '@/components/ui/Foundation'
import { useNetworkHealth } from '@/hooks/useNetworkHealth'
import { getAllNetworks, NETWORKS } from '@/lib/genlayer/networks'
import {
  readTransactions,
  TRANSACTION_EVENT,
  isTerminalTransaction,
  type TransactionRecord,
} from '@/lib/genlayer/transaction-store'

export default function DashboardPage() {
  const { address } = useConnection()
  const [transactions, setTransactions] = useState<TransactionRecord[]>([])
  const health = useNetworkHealth()
  useEffect(() => {
    const refresh = () =>
      setTransactions(
        readTransactions()
          .filter((item) => !address || item.account.toLowerCase() === address.toLowerCase())
          .sort((a, b) => b.createdAt - a.createdAt)
      )
    refresh()
    window.addEventListener(TRANSACTION_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(TRANSACTION_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [address])
  const pending = transactions.filter((item) => !isTerminalTransaction(item))
  return (
    <AppPage
      eyebrow="Workspace"
      title="Overview"
      description="Discover an Intelligent Contract, review an action, and follow its outcome. Keep the details you need within reach."
      actions={
        <Link href="/registry" className="sy-button sy-button-primary">
          Discover contracts ↗
        </Link>
      }
    >
      <div className="sy-stat-grid">
        <div>
          <p>Recorded in this browser</p>
          <strong>{transactions.length}</strong>
          <span>Submitted actions, scoped to the connected wallet when available.</span>
        </div>
        <div>
          <p>Still being tracked</p>
          <strong>{pending.length}</strong>
          <span>A submission or decision can still be awaiting final settlement.</span>
        </div>
        <div>
          <p>Successful and finalized</p>
          <strong>
            {transactions.filter((item) => item.successful && item.phase === 'finalized').length}
          </strong>
          <span>Execution and protocol finality are both required.</span>
        </div>
      </div>
      <div className="sy-dashboard-grid">
        <section className="sy-panel">
          <div className="sy-section-heading">
            <h2>Recent actions</h2>
            <Link className="sy-text-link" href="/history">
              All transactions ↗
            </Link>
          </div>
          <p className="sy-caption">
            Browser records preserve submitted identities. Clearing site storage removes these local
            records.
          </p>
          {transactions.length ? (
            <ul className="sy-record-list">
              {transactions.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>
                      {item.kind === 'deploy'
                        ? (item.contractName ?? 'Contract deployment')
                        : (item.method ?? 'Contract action')}
                    </strong>
                    <p>
                      {NETWORKS[item.networkId].name} ·{' '}
                      {new Date(item.createdAt).toLocaleDateString()}
                    </p>
                    <code>
                      {item.hash.slice(0, 12)}…{item.hash.slice(-8)}
                    </code>
                  </div>
                  <Badge
                    state={
                      item.successful ? 'success' : item.phase === 'failed' ? 'error' : 'pending'
                    }
                  >
                    {item.phase}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="Your first action starts here"
              action={
                <Link className="sy-text-link" href="/registry">
                  Explore recorded contracts ↗
                </Link>
              }
            >
              Open a contract to inspect its public methods. You can read before connecting a wallet
              where the environment supports it.
            </EmptyState>
          )}
        </section>
        <section className="sy-panel">
          <div className="sy-section-heading">
            <h2>Environments</h2>
            <Link className="sy-text-link" href="/settings">
              Details ↗
            </Link>
          </div>
          <p className="sy-caption">
            Readiness is checked against required capabilities. A reachable endpoint alone is
            insufficient.
          </p>
          <ul className="sy-environment-list">
            {getAllNetworks()
              .filter((item) => item.status !== 'retired')
              .map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    <p>
                      {item.status === 'preview'
                        ? 'Preview environment'
                        : item.writeEnabled
                          ? 'Development environment'
                          : 'Required contract node unavailable'}
                    </p>
                  </div>
                  <Badge
                    state={
                      !item.writeEnabled || health[item.id] === 'idle'
                        ? 'neutral'
                        : health[item.id] === 'up'
                          ? 'success'
                          : health[item.id] === 'down'
                            ? 'error'
                            : 'pending'
                    }
                  >
                    {!item.writeEnabled
                      ? 'Unavailable'
                      : health[item.id] === 'idle'
                        ? 'Select to check'
                      : health[item.id] === 'loading'
                        ? 'Checking'
                        : health[item.id] === 'up'
                          ? 'Ready'
                          : health[item.id] === 'slow'
                            ? 'Slow response'
                            : 'Unavailable'}
                  </Badge>
                </li>
              ))}
          </ul>
        </section>
      </div>
      <section className="sy-next-step">
        <p className="sy-eyebrow">FROM IDEA TO ACTION</p>
        <h2>
          Build something
          <br />
          <em>people can use.</em>
        </h2>
        <p>
          Start with an example or bring your own contract. Check its runtime schema and review the
          transaction before deployment.
        </p>
        <Link className="sy-button sy-button-secondary" href="/templates">
          Explore examples ↗
        </Link>
        <Link className="sy-text-link" href="/deploy">
          Deploy a contract ↗
        </Link>
      </section>
    </AppPage>
  )
}
