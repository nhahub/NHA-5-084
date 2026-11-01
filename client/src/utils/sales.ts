import { fmtNumber } from '@/lib/format'
import {
  PAYMENT_METHOD_LABELS,
  SALE_STATUS_LABELS,
  type PaymentMethod,
  type Sale,
  type SaleItem,
} from '@/lib/types'

export const round2 = (n: number) =>
  Math.round((n + Math.abs(n) * 1e-12) * 100) / 100
export const round3 = (n: number) =>
  Math.round((n + Math.abs(n) * 1e-12) * 1000) / 1000

export const fmt = (n: number) => fmtNumber(n, 2)

// توزيع المبلغ على طرق الدفع المختارة بالتساوي، والباقي على آخر طريقة
export function splitPayments(
  methods: PaymentMethod[],
  amount: number,
): Array<{ paymentMethod: PaymentMethod; amount: number }> {
  const n = methods.length
  if (n === 0 || amount <= 0) return []
  const each = round2(amount / n)
  const parts = methods.map((paymentMethod) => ({
    paymentMethod,
    amount: each,
  }))
  const sum = round2(parts.reduce((a, p) => a + p.amount, 0))
  const diff = round2(amount - sum)
  if (diff !== 0) {
    parts[parts.length - 1].amount = round2(parts[parts.length - 1].amount + diff)
  }
  return parts.filter((p) => p.amount > 0)
}

// تنسيق الوزن بدون أصفار زائدة (حتى 3 خانات عشرية)
export const fmtWeight = (n: number) => {
  if (!(n > 0)) return ''
  return n.toFixed(3).replace(/\.?0+$/, '')
}

export const num = (v: string) => (v === '' ? Number.NaN : Number(v))
export const valid = (x: number) => !Number.isNaN(x) && x > 0

export const toDateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const startOfDay = (d: Date) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export const endOfDay = (d: Date) => {
  const x = new Date(d)
  x.setHours(23, 59, 59, 999)
  return x
}

export const endOfMonth = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999)

export const endOfYear = (d: Date) =>
  new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999)

const p2 = (n: number) => String(n).padStart(2, '0')

export const fmtDate = (d: Date | string | null | undefined): string => {
  if (d == null) return '—'
  const x = typeof d === 'string' ? new Date(d) : d
  if (Number.isNaN(x.getTime())) return '—'
  return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`
}

export const fmtDateTime = (iso: string | null | undefined): string => {
  if (iso == null) return '—'
  const x = new Date(iso)
  if (Number.isNaN(x.getTime())) return '—'
  return `${fmtDate(x)} ${p2(x.getHours())}:${p2(x.getMinutes())}`
}

// تحييف: stored weight = rawWeight when carat is 925, otherwise raw / 925 * carat
export const refine = (raw: number, carat: number) =>
  Math.abs(carat - 925) < 1e-9 ? round3(raw) : round3((raw / 925) * carat)

// "منذ قد إيه" — Arabic human-friendly time ago
export const timeAgoAr = (iso: string | null): string => {
  if (!iso) return '—'
  const diff = Date.now() - new Date(iso).getTime()
  if (diff < 0) return 'الآن'
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'منذ لحظات'
  if (mins < 60) return `منذ ${mins} دقيقة`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `منذ ${hours} ساعة`
  const days = Math.floor(hours / 24)
  if (days < 7)
    return days === 1 ? 'منذ يوم' : days === 2 ? 'منذ يومين' : `منذ ${days} أيام`
  const weeks = Math.floor(days / 7)
  if (weeks < 5) return weeks === 1 ? 'منذ أسبوع' : `منذ ${weeks} أسابيع`
  const months = Math.floor(days / 30)
  if (months < 12) return months === 1 ? 'منذ شهر' : `منذ ${months} أشهر`
  const years = Math.floor(days / 365)
  return years === 1 ? 'منذ سنة' : `منذ ${years} سنوات`
}

export function normalizeEgyptPhone(raw: string): string {
  let phone = (raw ?? '').replace(/[^\d]/g, '')
  if (!phone) return ''
  if (phone.startsWith('00')) phone = phone.slice(2)
  if (phone.startsWith('0')) phone = `20${phone.slice(1)}`
  else if (!phone.startsWith('20')) phone = `20${phone}`
  return phone
}

export function categoryTypeLabel(categoryType: string): string {
  if (categoryType === 'ITEM') return 'فضة'
  if (categoryType === 'BULLION') return 'سبيكة'
  return 'ورشة'
}

export function profitCls(v: number): string {
  return v >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
}

const splitWeight = (w: number) => {
  const s = w.toFixed(3).replace(/\.?0+$/, '')
  const dot = s.indexOf('.')
  if (dot === -1) return { whole: s, milli: '' }
  return { whole: s.slice(0, dot), milli: s.slice(dot + 1) }
}

function receiptTypeOf(it: SaleItem): string {
  if (it.category.categoryType === 'WORKSHOP') return 'خدمة'
  if (it.category.categoryType === 'BULLION') return 'سبيكة'
  if (it.systemType?.slug === 'men') return 'رجالي'
  if (it.systemType?.slug === 'women') return 'حريمي'
  return ''
}

export function buildReceiptHtml(sale: Sale, branchName: string) {
  // تجميع العناصر: نفس الصنف ونفس النوع (رجالي/حريمي) تُجمع في صف واحد مع جمع الوزن وعدد القطع.
  // السبائك تُجمع حسب الشركة المصنعة + وزن السبيكة، والوزن المعروض هو الوزن الخام قبل التحييف.
  const groupMap = new Map<
    string,
    {
      name: string
      type: string
      carats: Set<string>
      count: number
      weight: number
      amount: number
    }
  >()
  for (const it of sale.items) {
    if (it.returned) continue
    const isBullion = it.category.categoryType === 'BULLION'
    const type = receiptTypeOf(it)
    const key = isBullion
      ? `${it.category.name}|سبيكة|${it.bullionTypeId}|${it.weightPerBullion}`
      : `${it.category.name}|${type}`
    let g = groupMap.get(key)
    if (!g) {
      g = {
        name: isBullion
          ? `${it.category.name} ${it.bullionTypeName ?? ''} (${it.weightPerBullion} جم)`
          : it.category.name,
        type,
        carats: new Set(),
        count: 0,
        weight: 0,
        amount: 0,
      }
      groupMap.set(key, g)
    }
    g.count += isBullion ? (it.bullionCount ?? 1) : 1
    g.weight += it.originalGrams ?? it.weightGrams
    g.amount += it.price
    if (it.carat && !isBullion) g.carats.add(it.carat)
  }

  const rowsHtml = [...groupMap.values()]
    .map((g) => {
      const isBullion = g.type === 'سبيكة'
      const itemLabel = isBullion
        ? g.name
        : `${g.name}${g.type ? ` ${g.type}` : ''}${g.carats.size === 1 ? ` (${[...g.carats][0]})` : ''}`
      const wt = g.weight > 0 ? splitWeight(g.weight) : null
      return `<tr>
  <td dir="ltr">${g.amount.toFixed(2)}</td>
  <td dir="ltr">${wt ? wt.milli : ''}</td>
  <td dir="ltr">${wt ? wt.whole : '—'}</td>
  <td>${g.count}</td>
  <td>${itemLabel}</td>
</tr>`
    })
    .join('')

  const row = (label: string, value: string) =>
    `<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;font-size:12px"><span style="color:#555">${label}</span><b style="white-space:nowrap">${value}</b></div>`

  const css = `
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;max-width:340px;margin:0 auto;padding:16px;color:#000;background:#fff}
  .basmala{text-align:center;margin-bottom:12px;padding:0 4px;font-size:18px;font-weight:700;color:#14532d;font-family:'Amiri','Traditional Arabic','Segoe UI',serif;line-height:1.9}
  .header{text-align:center;border-bottom:2px solid #000;padding-bottom:8px}
  .header h1{margin:0;font-size:19px;font-weight:800;letter-spacing:.5px}
  .header .branch{margin:4px 0 0;font-size:13px;font-weight:700}
  .header .sub{margin:3px 0 0;font-size:12px}
  .header .meta{margin:2px 0 0;font-size:11px;color:#555}
  .info{padding:8px 0;font-size:12px}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-top:4px}
  th,td{border:1px solid #000;padding:4px 3px;text-align:center;vertical-align:middle}
  thead th{font-weight:700}
  thead tr:first-child th{border-bottom-width:2px}
  .totals{border-top:2px solid #000;margin-top:10px;padding-top:8px}
  .pay{font-size:10px;color:#555;margin-top:10px}`

  const inner = `
  <p class="basmala">﴿وَأَقِيمُوا الْوَزْنَ بِالْقِسْطِ وَلَا تُخْسِرُوا الْمِيزَانَ﴾</p>
  <div class="header">
    <h1>Elkhalil Silver</h1>
    <p class="branch">فرع: ${branchName}</p>
    <p class="sub">إيصال #${sale.id}</p>
    <p class="meta">${new Date(sale.createdAt).toLocaleString('ar-EG')}</p>
  </div>
  <table>
    <thead>
      <tr>
        <th>المبلغ</th>
         <th>الملي</th>
        <th>الجرامات</th>
        <th>العدد</th>
        <th>الصنف</th>
      </tr>
      <tr>
        <th>جنيه</th>
        <th>ملي</th>
        <th>جم</th>
        <th></th>
        <th></th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <div class="totals">
    ${row('الإجمالي', `${sale.total.toFixed(2)} جنيه`)}
    ${row('المدفوع', `${sale.paidAmount.toFixed(2)} جنيه`)}
    ${row('المتبقي', `${sale.remainingAmount.toFixed(2)} جنيه`)}
  </div>
  <div class="info">
    ${row('الحالة', SALE_STATUS_LABELS[sale.status] ?? sale.status)}
    ${sale.customerName ? row('العميل', sale.customerName) : ''}
    ${sale.customerPhone ? row('الهاتف', sale.customerPhone) : ''}
  </div>
  <p class="pay">${sale.paymentMethods.map((m) => PAYMENT_METHOD_LABELS[m]).join(' · ')}${sale.note ? ` — ${sale.note}` : ''}</p>
  ${sale.reservationNote ? `<p class="pay">ملاحظة حجز: ${sale.reservationNote}</p>` : ''}`

  return `<!doctype html>
<html dir="rtl" lang="ar"><head><meta charset="utf-8"/><title>إيصال #${sale.id}</title>
<style>${css}</style></head>
<body>
  <div class="receipt">${inner}</div>
</body></html>`
}

export function printReceipt(sale: Sale, branchName: string) {
  const w = window.open('', '_blank', 'width=380,height=640')
  if (!w) return
  w.document.write(buildReceiptHtml(sale, branchName))
  w.document.close()
  w.focus()
  w.print()
}

export function buildWhatsAppMessage(sale: Sale, branchName: string) {
  const groupMap = new Map<
    string,
    { label: string; count: number; weight: number; amount: number }
  >()
  for (const it of sale.items) {
    if (it.returned) continue
    const isBullion = it.category.categoryType === 'BULLION'
    const type = receiptTypeOf(it)
    const key = isBullion
      ? `${it.category.name}|سبيكة|${it.bullionTypeId}|${it.weightPerBullion}`
      : `${it.category.name}|${type}`
    let g = groupMap.get(key)
    if (!g) {
      g = {
        label: isBullion
          ? `${it.category.name} ${it.bullionTypeName ?? ''} (${it.weightPerBullion} جم)`
          : `${it.category.name}${type ? ` ${type}` : ''}`,
        count: 0,
        weight: 0,
        amount: 0,
      }
      groupMap.set(key, g)
    }
    g.count += isBullion ? (it.bullionCount ?? 1) : 1
    g.weight += it.originalGrams ?? it.weightGrams
    g.amount += it.price
  }

  const lines: string[] = []
  lines.push('﴿وَأَقِيمُوا الْوَزْنَ بِالْقِسْطِ وَلَا تُخْسِرُوا الْمِيزَانَ﴾')
  lines.push('')
  lines.push(`🧾 إيصال #${sale.id} — فرع: ${branchName}`)
  lines.push(`📅 ${new Date(sale.createdAt).toLocaleString('ar-EG')}`)
  if (sale.customerName) lines.push(`👤 العميل: ${sale.customerName}`)
  lines.push('')
  for (const g of groupMap.values()) {
    const weight = g.weight > 0 ? `${fmtWeight(g.weight)} جم` : ''
    lines.push(
      `• ${g.label}${g.count > 1 ? ` (${g.count})` : ''}${weight ? ` — ${weight}` : ''}`,
    )
    lines.push(`   ${fmt(g.amount)} ج.م`)
  }
  lines.push('')
  lines.push(`💰 الإجمالي: ${fmt(sale.total)} ج.م`)
  if (sale.status !== 'RETURNED') {
    lines.push(`💵 المدفوع: ${fmt(sale.paidAmount)} ج.م`)
    if (sale.remainingAmount > 0)
      lines.push(`⏳ المتبقي: ${fmt(sale.remainingAmount)} ج.م`)
  }
  if (sale.paymentMethods.length)
    lines.push(
      `💳 طرق الدفع: ${sale.paymentMethods.map((m) => PAYMENT_METHOD_LABELS[m]).join('، ')}`,
    )
  if (sale.note) lines.push(`📝 ملاحظة: ${sale.note}`)
  lines.push('')
  lines.push('Elkhalil Silver — شكرًا لتعاملكم معنا 🙏')
  return lines.join('\n')
}

export function whatsappSale(sale: Sale, branchName: string) {
  if (!sale.customerPhone) return
  const phone = normalizeEgyptPhone(sale.customerPhone)
  if (!phone) return
  const msg = buildWhatsAppMessage(sale, branchName)
  window.open(
    `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`,
    '_blank',
    'noopener,noreferrer',
  )
}
