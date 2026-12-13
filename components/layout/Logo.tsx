import Link from 'next/link'
import clsx from 'clsx'
import BrandMark from '@/components/brand/BrandMark'

export default function Logo({ showMark = true, className }: { showMark?: boolean; className?: string }) {
  return (
    <Link href="/" aria-label="Shipyard home" className={clsx('sy-brand', className)}>
      {showMark && <BrandMark className="sy-brand-mark" />}
      <span>Shipyard</span>
    </Link>
  )
}
