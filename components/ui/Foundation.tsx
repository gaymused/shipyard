'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' }) {
  return (
    <button type="button" className={`sy-button sy-button-${variant} ${className}`} {...props} />
  )
}

export function Field({
  label,
  hint,
  error,
  id: providedId,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const generatedId = useId()
  const id = providedId ?? generatedId
  return (
    <div className="sy-field">
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
        }
      />
      {hint && <p id={`${id}-hint`}>{hint}</p>}
      {error && (
        <p id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export function Badge({
  children,
  state = 'neutral',
}: {
  children: ReactNode
  state?: 'neutral' | 'pending' | 'success' | 'error'
}) {
  return (
    <span className={`sy-badge sy-badge-${state}`}>
      <span aria-hidden="true">
        {state === 'success' ? '✓' : state === 'error' ? '!' : state === 'pending' ? '◷' : '·'}
      </span>
      {children}
    </span>
  )
}

export function Notice({
  title,
  children,
  error = false,
}: {
  title: string
  children: ReactNode
  error?: boolean
}) {
  return (
    <div
      className={`sy-notice${error ? ' sy-notice-error' : ''}`}
      role={error ? 'alert' : 'status'}
    >
      <strong>{title}</strong>
      <div>{children}</div>
    </div>
  )
}

export function Skeleton({ label = 'Loading content' }: { label?: string }) {
  return (
    <div className="sy-skeleton" role="status" aria-label={label}>
      <span />
      <span />
      <span />
    </div>
  )
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="sy-empty">
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  )
}

export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [open])
  return (
    <dialog
      ref={ref}
      className="sy-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
      <Button variant="secondary" onClick={onClose}>
        Close
      </Button>
    </dialog>
  )
}

export function Tabs({
  label,
  items,
}: {
  label: string
  items: { id: string; title: string; content: ReactNode }[]
}) {
  const [active, setActive] = useState(items[0]?.id)
  const prefix = useId()
  return (
    <div className="sy-tabs">
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={(event) => {
          const current = items.findIndex((item) => item.id === active)
          const next =
            event.key === 'ArrowRight'
              ? (current + 1) % items.length
              : event.key === 'ArrowLeft'
                ? (current - 1 + items.length) % items.length
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? items.length - 1
                    : -1
          if (next < 0) return
          event.preventDefault()
          setActive(items[next].id)
          document.getElementById(`${prefix}-tab-${items[next].id}`)?.focus()
        }}
      >
        {items.map((item) => (
          <button
            type="button"
            role="tab"
            key={item.id}
            id={`${prefix}-tab-${item.id}`}
            aria-selected={active === item.id}
            aria-controls={`${prefix}-panel-${item.id}`}
            tabIndex={active === item.id ? 0 : -1}
            onClick={() => setActive(item.id)}
          >
            {item.title}
          </button>
        ))}
      </div>
      {items.map((item) => (
        <section
          role="tabpanel"
          key={item.id}
          id={`${prefix}-panel-${item.id}`}
          aria-labelledby={`${prefix}-tab-${item.id}`}
          hidden={active !== item.id}
          tabIndex={0}
        >
          {item.content}
        </section>
      ))}
    </div>
  )
}

export function Timeline({
  steps,
}: {
  steps: { title: string; detail: string; state: 'complete' | 'current' | 'waiting' }[]
}) {
  return (
    <ol className="sy-timeline" aria-label="Transaction progress">
      {steps.map((step) => (
        <li
          key={step.title}
          data-state={step.state}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <span aria-hidden="true">
            {step.state === 'complete' ? '✓' : step.state === 'current' ? '◷' : '·'}
          </span>
          <div>
            <strong>{step.title}</strong>
            <p>{step.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

export function Table({
  caption,
  headings,
  rows,
}: {
  caption: string
  headings: string[]
  rows: ReactNode[][]
}) {
  return (
    <div className="sy-table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table className="sy-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, column) => (
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
