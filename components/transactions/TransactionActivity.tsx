'use client'

import { useEffect, useState } from 'react'
import { useConnection } from 'wagmi'
import {
  readTransactions,
  TRANSACTION_EVENT,
  type TransactionRecord,
} from '@/lib/genlayer/transaction-store'
import TransactionStatus from './TransactionStatus'

export default function TransactionActivity() {
  const { address } = useConnection()
  const [transactions, setTransactions] = useState<TransactionRecord[]>([])
  useEffect(() => {
    const update = () => setTransactions(readTransactions())
    update()
    window.addEventListener(TRANSACTION_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(TRANSACTION_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  const visible = transactions.filter(
    (item) => !address || item.account.toLowerCase() === address.toLowerCase()
  )
  return (
    <section className="my-6 space-y-4" aria-label="Recorded transactions">
      <h2 className="text-lg font-semibold">Transactions and recovery</h2>
      <p className="text-sm">
        Submission records are retained in this browser. Connect the submitting wallet to use
        verified recovery actions.
      </p>
      {!visible.length && <p className="text-sm">No recorded transactions in this browser.</p>}
      {visible.map((item) => (
        <TransactionStatus key={item.id} transaction={item} />
      ))}
    </section>
  )
}
