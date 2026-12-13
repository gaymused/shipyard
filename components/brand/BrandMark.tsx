import { BRAND_MARK_PATH, BRAND_MARK_VIEWBOX } from '@/lib/brand'

/** Decorative mark. The surrounding link or wordmark supplies its accessible name. */
export default function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={BRAND_MARK_VIEWBOX} width="24" height="26.4" fill="currentColor" aria-hidden="true" focusable="false" data-brand-mark="anchor">
      <path d={BRAND_MARK_PATH} />
    </svg>
  )
}
