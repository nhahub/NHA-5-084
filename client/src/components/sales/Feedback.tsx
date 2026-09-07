import { History } from 'lucide-react'
import { btn } from '@/constants/sales'

export function SkeletonRows() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="h-20 w-full animate-pulse rounded-xl border bg-muted/50"
        />
      ))}
    </div>
  )
}

export function EmptyBox({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-12 text-center">
      <History className="h-8 w-8 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  )
}

export function Pager({
  page,
  pages,
  onPrev,
  onNext,
}: {
  page: number
  pages: number
  onPrev: () => void
  onNext: () => void
}) {
  return (
    <div className="flex items-center justify-between pt-1">
      <p className="text-sm text-muted-foreground">
        صفحة {page} من {pages}
      </p>
      <div className="flex gap-2">
        <button type="button" disabled={page <= 1} onClick={onPrev} className={btn.outline}>
          السابق
        </button>
        <button type="button" disabled={page >= pages} onClick={onNext} className={btn.outline}>
          التالي
        </button>
      </div>
    </div>
  )
}
