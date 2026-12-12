import type { CSSProperties } from 'react'
import { LANDING as S } from './content'

export function NavLinks({ mobile = false }: { mobile?: boolean }) {
  const entries = mobile ? [{ id: 'hero', num: '00', label: 'The field' }, ...S.nav] : S.nav
  return entries.map((item) => (
    <a
      key={item.id}
      className={mobile ? 'menu-link' : 'nav-link'}
      data-spy={item.id}
      href={`#${item.id}`}
    >
      <b>{item.num}</b>
      {item.label}
    </a>
  ))
}

export function Capabilities() {
  return S.capabilities.rows.map((row, index) => (
    <article
      className={`cap-row${index === 0 ? ' open' : ''}`}
      key={row.num}
      data-reveal
      style={{ '--d': `${index * 0.06}s` } as CSSProperties}
    >
      <button
        type="button"
        className="cap-head"
        aria-expanded={index === 0}
        aria-controls={`capability-${row.num}`}
      >
        <span className="cap-num">{row.num}</span>
        <canvas
          className="cap-preview"
          width={112}
          height={64}
          data-fn={row.preview}
          data-mode={row.mode}
          aria-hidden="true"
        />
        <span className="cap-name">
          {row.name}
          <span className="cap-tag">{row.tag}</span>
        </span>
        <span className="cap-desc">{row.desc}</span>
        <span className="cap-x" aria-hidden="true">
          +
        </span>
      </button>
      <div className="cap-body" id={`capability-${row.num}`}>
        <div className="cap-body-clip">
          <div className="cap-body-in">
            <p>{row.detail}</p>
            <ul className="chips">
              {row.specs.map((spec) => (
                <li key={spec}>{spec}</li>
              ))}
            </ul>
            <button type="button" className="cap-apply" data-preset={row.preset}>
              APPLY TO LIVE FIELD ↗
            </button>
          </div>
        </div>
      </div>
    </article>
  ))
}

export function CapabilityHeading() {
  return (
    <>
      <div>
        <p className="sec-index">{S.capabilities.index}</p>
        <h2 className="sec-title">
          {S.capabilities.titleA}
          <br />
          <em>{S.capabilities.titleB}</em>
        </h2>
      </div>
      <p className="sec-blurb">{S.capabilities.blurb}</p>
    </>
  )
}

export function ResearchIntro() {
  const count = S.research.entries.filter((entry) => entry.archive).length
  return (
    <>
      <p className="sec-index">{S.research.index}</p>
      <h2 className="sec-title">
        {S.research.titleA}
        <br />
        <em>{S.research.titleB}</em>
      </h2>
      <p className="sec-blurb">{S.research.blurb}</p>
      <div className="res-stats">
        {S.research.stats.map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <button type="button" id="archiveBtn" aria-expanded="false">
        SHOW {count} FROM THE ARCHIVE +
      </button>
    </>
  )
}

export function Notes() {
  return S.research.entries.map((entry, index) => (
    <article
      key={entry.key}
      className={`paper${index === 0 ? ' open' : ''}${entry.archive ? ' paper-archive' : ''}`}
      data-paper={entry.key}
      hidden={Boolean(entry.archive)}
      data-reveal
      style={{ '--d': `${index * 0.05}s` } as CSSProperties}
    >
      <p className="paper-meta">
        {entry.meta}
        {entry.badge && <span className="tag-oral">{entry.badge}</span>}
      </p>
      <h3 className="paper-title" dangerouslySetInnerHTML={{ __html: entry.title }} />
      <p className="paper-authors">{entry.authors}</p>
      <div className="paper-tags">
        {entry.tags.map((tag) => (
          <span key={tag}>{tag}</span>
        ))}
      </div>
      <div className="paper-abstract" id={`note-${entry.key}`}>
        <div className="paper-abstract-clip">
          <div className="paper-abstract-in">
            <p>{entry.abstract}</p>
            {entry.figure && (
              <figure id="figWrap">
                <canvas
                  id="figCanvas"
                  width={240}
                  height={132}
                  aria-label="Illustration of prepare, review, and follow stages"
                />
                <figcaption>{S.research.figure.caption}</figcaption>
                <ul className="fig-legend">
                  {S.research.figure.bars.map((bar) => (
                    <li key={bar.label}>
                      <i className={bar.sw} />
                      {bar.label}
                    </li>
                  ))}
                </ul>
              </figure>
            )}
          </div>
        </div>
      </div>
      <div className="paper-actions">
        <button
          type="button"
          className="paper-abstract-btn"
          aria-controls={`note-${entry.key}`}
          aria-expanded={index === 0}
        >
          {index === 0 ? 'DETAILS −' : 'DETAILS +'}
        </button>
        <button type="button" className="paper-bibtex" data-paper={entry.key}>
          COPY REFERENCE
        </button>
      </div>
    </article>
  ))
}

export function AccessIntro() {
  return (
    <>
      <p className="sec-index">{S.cta.index}</p>
      <h2 className="cta-title">
        {S.cta.titleA}
        <br />
        <em>{S.cta.titleB}</em>
      </h2>
      <p>{S.cta.body}</p>
      <p className="cta-queue">
        <i />
        YOUR NEXT ACTION STARTS WITH A REVIEW
      </p>
      <a className="cta-mail" href="/deploy">
        BUILD WITH A CONTRACT ↗
      </a>
    </>
  )
}

export function FooterGrid() {
  return (
    <>
      <div>
        <h4>{S.brand}</h4>
        <p className="f-about">{S.footer.about}</p>
      </div>
      {S.footer.columns.map((column) => (
        <div key={column.title}>
          <h4>{column.title}</h4>
          <ul>
            {column.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div>
        <h4>PROTOCOL</h4>
        <p className="f-status">
          <i />
          {S.footer.status}
        </p>
        <p id="footClock">--:--:-- UTC</p>
        <details className="colophon">
          <summary>Colophon</summary>
          <p>{S.footer.colophon}</p>
        </details>
      </div>
    </>
  )
}

export function FooterLegal() {
  return (
    <>
      {S.footer.legal.map((line) => (
        <span key={line}>{line}</span>
      ))}
      <button type="button" id="topBtn">
        {S.footer.top}
      </button>
    </>
  )
}
