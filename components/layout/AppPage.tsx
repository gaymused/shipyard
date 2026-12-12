import type { ReactNode } from 'react'

export default function AppPage({
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  eyebrow: string
  title: ReactNode
  description: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="sy-page">
      <header className="sy-page-heading">
        <div>
          <p className="sy-eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p className="sy-page-description">{description}</p>
        </div>
        {actions && <div className="sy-page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  )
}
