'use client'

import { useState } from 'react'
import TypographyControls from '@/components/ui/TypographyControls'
import { useConnection } from 'wagmi'
import AppPage from '@/components/layout/AppPage'
import { Badge, Button, Notice } from '@/components/ui/Foundation'
import { useTheme, type Appearance } from '@/components/providers/ThemeProvider'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import { readTransactions } from '@/lib/genlayer/transaction-store'
import { getAllNetworks } from '@/lib/genlayer/networks'
import {
  parseTransactionArchive,
  importTransactionArchive,
} from '@/lib/genlayer/transaction-archive'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'

export default function SettingsPage() {
  const { appearance, setAppearance } = useTheme()
  const { isConnected } = useConnection()
  const auth = useAuth()
  const [exported, setExported] = useState(false)
  const [archive, setArchive] = useState<TransactionRecord[] | null>(null)
  const [archiveError, setArchiveError] = useState<string | null>(null)
  const [imported, setImported] = useState<{ imported: number; existing: number } | null>(null)
  function exportHistory() {
    const content = {
      kind: 'shipyard-transactions',
      version: 1,
      exportedAt: new Date().toISOString(),
      records: readTransactions(),
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' })
    )
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'shipyard-transactions.json'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setExported(true)
  }
  return (
    <AppPage
      eyebrow="WORKSPACE / SETTINGS"
      title={
        <>
          Make yourself
          <br />
          <em>at home.</em>
        </>
      }
      description="Manage appearance, your sign-in session, and the records retained in this browser."
    >
      <div className="sy-dashboard-grid">
        <section className="sy-panel">
          <h2>Appearance</h2>
          <TypographyControls />
          <p className="sy-page-description">
            Follow your device or choose a persistent preference.
          </p>
          <div className="sy-control-row" role="group" aria-label="Appearance preference">
            {(['light', 'dark', 'system'] as Appearance[]).map((value) => (
              <Button
                key={value}
                variant={appearance === value ? 'primary' : 'secondary'}
                aria-pressed={appearance === value}
                onClick={() => setAppearance(value)}
              >
                {value[0].toUpperCase() + value.slice(1)}
              </Button>
            ))}
          </div>
        </section>
        <section className="sy-panel">
          <h2>Wallet and sign-in</h2>
          <p className="sy-page-description">
            Connecting enables wallet requests. Signing in creates an authenticated Shipyard
            session; these are separate actions.
          </p>
          {auth.authenticated ? (
            <>
              <Badge state="success">Signed in</Badge>
              <p className="sy-caption" style={{ overflowWrap: 'anywhere', marginBlock: 16 }}>
                {auth.sessionAddress}
              </p>
              <Button variant="secondary" onClick={() => void auth.signOut()}>
                Sign out
              </Button>
            </>
          ) : (
            <>
              <p className="sy-caption" style={{ marginBlock: 16 }}>
                {isConnected
                  ? 'Your wallet is connected. Sign in to access authenticated records and source verification.'
                  : 'Connect a wallet using the header, then sign in here.'}
              </p>
              <Button
                disabled={!isConnected || auth.status === 'loading'}
                onClick={() => void auth.signIn()}
              >
                Sign in with wallet
              </Button>
            </>
          )}
          {auth.error && (
            <Notice title="Sign-in could not complete" error>
              {auth.error}
            </Notice>
          )}
        </section>
      </div>
      <section className="sy-panel" style={{ marginTop: 28 }}>
        <h2>Browser records</h2>
        <p className="sy-page-description">
          Export submitted transaction identities before changing browsers or clearing site storage.
          This archive contains public transaction information and locally recorded observations. It
          is not independent proof of an outcome.
        </p>
        <div className="sy-control-row">
          <Button variant="secondary" onClick={exportHistory}>
            Export transaction archive
          </Button>
        </div>
        {exported && (
          <Notice title="Archive prepared">
            Keep the downloaded JSON file somewhere you can find it. It contains no wallet private
            keys.
          </Notice>
        )}
      </section>
      <section className="sy-panel sy-stack" style={{ marginTop: 28 }}>
        <div>
          <h2>Restore transaction references</h2>
          <p className="sy-page-description">
            Choose a Shipyard JSON archive up to 2 MiB and 500 records. Imported records start
            unresolved. Resume tracking to obtain current RPC evidence before treating an action as
            complete. Existing browser records are retained.
          </p>
        </div>
        <div className="sy-field">
          <label htmlFor="transaction-archive">Transaction archive</label>
          <input
            id="transaction-archive"
            type="file"
            accept=".json,application/json"
            onChange={async (event) => {
              const file = event.target.files?.[0]
              setArchive(null)
              setArchiveError(null)
              setImported(null)
              if (!file) return
              try {
                if (file.size > 2_097_152) throw new Error('The archive exceeds the 2 MiB limit.')
                setArchive(parseTransactionArchive(await file.text()))
              } catch (cause) {
                setArchiveError(
                  cause instanceof Error ? cause.message : 'The archive could not be read.'
                )
              }
            }}
          />
        </div>
        {archive && (
          <Notice title="Archive ready to review">
            <p>
              {archive.length} transaction references passed format validation. Success flags, fee
              settlement claims, and recovery actions from the file will not be trusted.
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                try {
                  setImported(importTransactionArchive(archive))
                  setArchive(null)
                } catch (cause) {
                  setArchiveError(
                    cause instanceof Error ? cause.message : 'Browser storage could not be updated.'
                  )
                }
              }}
            >
              Import these references
            </Button>
          </Notice>
        )}
        {imported && (
          <Notice title="References imported">
            {imported.imported} new records added; {imported.existing} existing records retained.
            Open Transactions to resume tracking.
          </Notice>
        )}
        {archiveError && (
          <Notice title="Archive could not be imported" error>
            {archiveError}
          </Notice>
        )}
      </section>
      <section className="sy-panel" style={{ marginTop: 28 }}>
        <h2>Environment policy</h2>
        <ul className="sy-environment-list">
          {getAllNetworks().map((network) => (
            <li key={network.id}>
              <div>
                <strong>{network.name}</strong>
                <p>{network.description}</p>
                {network.resetsExpected && (
                  <p>
                    State resets are expected. Keep the environment and submitted identity with
                    every record.
                  </p>
                )}
              </div>
              <Badge>
                {network.status === 'retired'
                  ? 'Historical'
                  : network.writeEnabled
                    ? 'Capability checked'
                    : 'Writes unavailable'}
              </Badge>
            </li>
          ))}
        </ul>
      </section>
    </AppPage>
  )
}
