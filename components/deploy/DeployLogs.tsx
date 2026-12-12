'use client'

import { useEffect, useState } from 'react'
import { useDeployStore } from '@/hooks/useDeployStore'
import { readTransactions, TRANSACTION_EVENT, type TransactionRecord } from '@/lib/genlayer/transaction-store'
import TransactionStatus from '@/components/transactions/TransactionStatus'

export default function DeployLogs() {
  const { deploy, resetDeploy } = useDeployStore()
  const [transaction, setTransaction] = useState<TransactionRecord | null>(null)
  useEffect(() => {
    const update = () => setTransaction(deploy.result ? readTransactions().find(item => item.id === deploy.result?.transactionId) ?? null : null)
    update()
    window.addEventListener(TRANSACTION_EVENT, update)
    return () => window.removeEventListener(TRANSACTION_EVENT, update)
  }, [deploy.result])
  return <section className="sy-stack" aria-label="Deployment activity">
    <div className="sy-section-heading"><h2>Deployment activity</h2>
      {!['deploying', 'validating'].includes(deploy.status) && <button type="button" onClick={resetDeploy} className="text-xs">Clear view</button>}
    </div>
    <ol className="sy-action-observations" aria-live="polite" aria-relevant="additions">
      {!deploy.logs.length && <li>Choose a contract and environment to begin.</li>}
      {deploy.logs.map(log => <li key={log.id}><time dateTime={new Date(log.timestamp).toISOString()} className="mr-2 text-xs">{new Date(log.timestamp).toLocaleTimeString()}</time><span className="break-words">{log.message}</span></li>)}
    </ol>
    {transaction && <TransactionStatus transaction={transaction} />}
    {deploy.status === 'pending' && <p role="status">Submitted. Finalization could not yet be confirmed. Resume this transaction in History.</p>}
    {deploy.result && !transaction && <p className="break-all">GenLayer transaction ID: {deploy.result.transactionHash}. <a href="/history">Open transaction history</a>.</p>}
    {deploy.error && <p role="alert">{deploy.error} <a href="/history">Check recorded submissions before retrying.</a></p>}
  </section>
}
