'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import TransactionReview from '@/components/transactions/TransactionReview'
import type { FeeQuote, ReviewDecision, ReviewQuote } from '@/lib/genlayer/transactions'

export function useTransactionReview() {
  const [quote, setQuote] = useState<FeeQuote | null>(null)
  const pending = useRef<((decision: ReviewDecision) => void) | null>(null)
  const lifetime = useRef<AbortController | null>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const focusFrame = useRef<number | null>(null)
  if (lifetime.current == null) {
    lifetime.current = new AbortController()
  }
  const resolve = useCallback((decision: ReviewDecision) => {
    pending.current?.(decision)
    pending.current = null
    setQuote(null)
    if (decision.action === 'cancel') {
      const target = returnFocus.current
      let frames = 0
      const restore = () => {
        if (!target?.isConnected || lifetime.current?.signal.aborted) return
        if (target.matches(':disabled') && frames++ < 120) {
          focusFrame.current = requestAnimationFrame(restore)
          return
        }
        if (!target.matches(':disabled')) target.focus()
        focusFrame.current = null
      }
      focusFrame.current = requestAnimationFrame(restore)
    }
  }, [])
  useEffect(() => {
    if (lifetime.current?.signal.aborted) lifetime.current = new AbortController()
    const rememberFocus = (event: FocusEvent) => {
      const target = event.target
      if (
        !pending.current &&
        target instanceof HTMLElement &&
        target !== document.body &&
        !target.closest('dialog')
      )
        returnFocus.current = target
    }
    document.addEventListener('focusin', rememberFocus)
    return () => {
      document.removeEventListener('focusin', rememberFocus)
      lifetime.current?.abort()
      if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current)
      pending.current?.({ action: 'cancel' })
      pending.current = null
    }
  }, [])
  const reviewQuote: ReviewQuote = useCallback(
    (next) =>
      new Promise<ReviewDecision>((done) => {
        pending.current?.({ action: 'cancel' })
        pending.current = done
        setQuote(next)
      }),
    []
  )
  return {
    reviewQuote,
    getSignal: () => {
      if (
        typeof document !== 'undefined' &&
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body &&
        !document.activeElement.closest('dialog')
      )
        returnFocus.current = document.activeElement
      return lifetime.current!.signal
    },
    reviewPanel: quote ? (
      <TransactionReview
        key={`${quote.quotedAt}:${quote.policy}`}
        quote={quote}
        onDecision={resolve}
      />
    ) : null
  }
}
