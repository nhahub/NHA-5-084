import { useState } from 'react'
import { CalendarDays, ChevronDown, ChevronUp, X } from 'lucide-react'

export type DateFilterPreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'week'
  | 'month'
  | 'quarter'
  | 'year'
  | 'lastYear'
  | 'day'
  | 'range'

export interface DateFilterState {
  preset: DateFilterPreset
  from: string
  to: string
}

export const emptyDateFilter = (): DateFilterState => ({ preset: 'all', from: '', to: '' })

export const todayDateFilter = (): DateFilterState => {
  const r = presetRange('today')
  return { preset: 'today', from: r.from.toISOString(), to: r.to.toISOString() }
}

const PRESETS: Array<{ key: DateFilterPreset; label: string; instant: boolean }> = [
  { key: 'all', label: 'كل الفترات', instant: true },
  { key: 'today', label: 'اليوم', instant: true },
  { key: 'yesterday', label: 'أمس', instant: true },
  { key: 'week', label: 'آخر 7 أيام', instant: true },
  { key: 'month', label: 'آخر 30 يوم', instant: true },
  { key: 'quarter', label: 'آخر 90 يوم', instant: true },
  { key: 'year', label: 'هذا العام', instant: true },
  { key: 'lastYear', label: 'العام الماضي', instant: true },
  { key: 'day', label: 'تاريخ محدد', instant: false },
  { key: 'range', label: 'نطاق تاريخي', instant: false },
]

const PRESET_LABELS: Record<DateFilterPreset, string> = {
  all: 'كل الفترات',
  today: 'اليوم',
  yesterday: 'أمس',
  week: 'آخر 7 أيام',
  month: 'آخر 30 يوم',
  quarter: 'آخر 90 يوم',
  year: 'هذا العام',
  lastYear: 'العام الماضي',
  day: 'تاريخ محدد',
  range: 'نطاق تاريخي',
}

function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

function endOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(23, 59, 59, 999)
  return x
}

function presetRange(key: Exclude<DateFilterPreset, 'all' | 'day' | 'range'>): { from: Date; to: Date } {
  const now = new Date()
  switch (key) {
    case 'yesterday': {
      const y = new Date(now)
      y.setDate(y.getDate() - 1)
      return { from: startOfDay(y), to: endOfDay(y) }
    }
    case 'week': {
      const f = new Date(now)
      f.setDate(f.getDate() - 6)
      return { from: startOfDay(f), to: endOfDay(now) }
    }
    case 'month': {
      const f = new Date(now)
      f.setDate(f.getDate() - 29)
      return { from: startOfDay(f), to: endOfDay(now) }
    }
    case 'quarter': {
      const f = new Date(now)
      f.setDate(f.getDate() - 89)
      return { from: startOfDay(f), to: endOfDay(now) }
    }
    case 'year':
      return { from: new Date(now.getFullYear(), 0, 1), to: endOfDay(now) }
    case 'lastYear': {
      const y = now.getFullYear() - 1
      return { from: new Date(y, 0, 1), to: new Date(y, 11, 31, 23, 59, 59, 999) }
    }
    default:
      return { from: startOfDay(now), to: endOfDay(now) }
  }
}

function toDateInput(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

function shortLabel(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

const btnBase =
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-50'

const chip =
  'h-9 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none'

interface DateFilterProps {
  value: DateFilterState
  onChange: (v: DateFilterState) => void
}

export function DateFilter({ value, onChange }: DateFilterProps) {
  const [open, setOpen] = useState(false)
  const [draftPreset, setDraftPreset] = useState<DateFilterPreset>(value.preset)
  const [dayStr, setDayStr] = useState(() =>
    value.preset === 'day' && value.from ? toDateInput(new Date(value.from)) : toDateInput(new Date()),
  )
  const [fromStr, setFromStr] = useState(() =>
    value.preset === 'range' && value.from ? toDateInput(new Date(value.from)) : toDateInput(new Date()),
  )
  const [toStr, setToStr] = useState(() =>
    value.preset === 'range' && value.to ? toDateInput(new Date(value.to)) : toDateInput(new Date()),
  )

  function selectPreset(key: DateFilterPreset) {
    setDraftPreset(key)
    if (key === 'all') {
      onChange(emptyDateFilter())
      setOpen(false)
      return
    }
    if (key !== 'day' && key !== 'range') {
      const r = presetRange(key)
      onChange({ preset: key, from: r.from.toISOString(), to: r.to.toISOString() })
      setOpen(false)
    }
  }

  function clear() {
    setDraftPreset('today')
    onChange(todayDateFilter())
    setOpen(false)
  }

  function apply() {
    if (draftPreset === 'all') {
      onChange(emptyDateFilter())
      setOpen(false)
      return
    }
    if (draftPreset === 'day') {
      if (!dayStr) return
      const [y, m, d] = dayStr.split('-').map(Number)
      const dt = new Date(y, m - 1, d)
      onChange({ preset: 'day', from: startOfDay(dt).toISOString(), to: endOfDay(dt).toISOString() })
      setOpen(false)
      return
    }
    if (draftPreset === 'range') {
      if (!fromStr || !toStr) return
      const [y1, m1, d1] = fromStr.split('-').map(Number)
      const [y2, m2, d2] = toStr.split('-').map(Number)
      const f = new Date(y1, m1 - 1, d1)
      const t = new Date(y2, m2 - 1, d2)
      if (f.getTime() > t.getTime()) return
      onChange({ preset: 'range', from: startOfDay(f).toISOString(), to: endOfDay(t).toISOString() })
      setOpen(false)
      return
    }
    const r = presetRange(draftPreset)
    onChange({ preset: draftPreset, from: r.from.toISOString(), to: r.to.toISOString() })
    setOpen(false)
  }

  const active = value.preset === 'all' ? 'all' : value.preset
  const activeLabel = PRESET_LABELS[active]

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`${btnBase} h-10 border border-input bg-card px-3 text-sm hover:bg-accent hover:text-accent-foreground`}
        aria-expanded={open}
      >
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        <span className="flex flex-col items-start leading-none">
          <span>{activeLabel}</span>
          {value.preset !== 'all' && (
            <span className="mt-0.5 text-[10px] text-muted-foreground" dir="ltr">
              {shortLabel(value.from)} – {shortLabel(value.to)}
            </span>
          )}
        </span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {value.preset !== 'all' && (
        <button
          type="button"
          onClick={clear}
          className="absolute -start-2 -top-2 inline-flex h-5 w-5 items-center justify-center rounded-full border bg-card text-muted-foreground hover:bg-accent"
          aria-label="مسح الفلترة"
        >
          <X className="h-3 w-3" />
        </button>
      )}
      {open && (
        <div className="absolute start-0 z-40 mt-2 w-[min(300px,calc(100vw-2rem))] rounded-xl border bg-card p-3 shadow-lg sm:w-max sm:min-w-[280px]">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => selectPreset(p.key)}
                className={`${chip} ${
                  draftPreset === p.key
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-input bg-card text-foreground hover:bg-accent'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {draftPreset === 'day' && (
            <div className="mt-3">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">التاريخ</label>
              <input
                type="date"
                className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                value={dayStr}
                onChange={(e) => setDayStr(e.target.value)}
              />
            </div>
          )}
          {draftPreset === 'range' && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">من</label>
                <input
                  type="date"
                  className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  value={fromStr}
                  onChange={(e) => setFromStr(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">إلى</label>
                <input
                  type="date"
                  className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  value={toStr}
                  onChange={(e) => setToStr(e.target.value)}
                />
              </div>
            </div>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className={`${btnBase} h-9 px-4 text-sm text-muted-foreground hover:bg-accent`}>
              إلغاء
            </button>
            <button
              type="button"
              onClick={apply}
              className={`${btnBase} h-9 bg-primary px-4 text-sm text-primary-foreground hover:bg-primary/90`}
            >
              تطبيق
            </button>
          </div>
        </div>
      )}
    </div>
  )
}