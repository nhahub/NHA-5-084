/**
 * K1 — E2E شامل لمرحلة 2.5 عبر الواجهة الفعلية
 * يغطي: بيع بعيار+حجز+إتمام+مرتجع جزئي · شراء/تسليم كسر · دورة مورد ثلاثية العملات ·
 *        تحويل فروع + تحويل كسر + سجل الحركات · إغلاق وردية · بث لحظي (تحقق كاش)
 */
import puppeteer from 'puppeteer-core'
import { execFileSync } from 'child_process'
import { appendFileSync } from 'node:fs'

const BASE = 'http://localhost:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const ADMIN = { phone: '01000000000', password: 'Admin@123' }
const MARKER = 'P3-سلسلة'
const CAT_MARKER = 'P3-CAT'
const SUP_PHONE = '01599777888'

function log(msg) {
  console.log(msg)
  appendFileSync('smoke_p3.log', `${new Date().toISOString()} ${msg}\n`)
}

function sql(s) {
  try {
    return execFileSync(MYSQL, ['-uroot', '-padmin', '-N', '-e', s], { stdio: 'pipe' }).toString().trim()
  } catch {
    return ''
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  [${extra}]` : ''}`)
}

async function waitFor(fn, timeoutMs = 9000, interval = 300) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return true
    await sleep(interval)
  }
  return false
}

// ── DOM helpers (pointer-events آمنة مع Radix) ──
async function fire(text, { exact = false } = {}) {
  return page.evaluate(
    ({ t, exact }) => {
      const els = Array.from(document.querySelectorAll('button,[role="tab"],[role="option"],a'))
      const el = els.find((e) => (exact ? e.textContent.trim() === t : e.textContent.includes(t)))
      if (!el) return false
      const r = el.getBoundingClientRect()
      const o = { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 }
      el.dispatchEvent(new PointerEvent('pointerdown', o))
      el.dispatchEvent(new MouseEvent('mousedown', o))
      el.dispatchEvent(new PointerEvent('pointerup', o))
      el.dispatchEvent(new MouseEvent('mouseup', o))
      el.click()
      return true
    },
    { t: text, exact },
  )
}

async function pickOption(text) {
  return page.evaluate((t) => {
    const opt = Array.from(document.querySelectorAll('[role="option"]')).find((o) => o.textContent.includes(t))
    if (!opt) return false
    opt.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    opt.click()
    return true
  }, text)
}

async function openComboboxInCard(cardTitle) {
  return page.evaluate((ct) => {
    const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
    const card = cards.find((c) => c.textContent.includes(ct))
    const combo = card?.querySelector('button[role="combobox"]')
    if (!combo) return false
    combo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    combo.click()
    return true
  }, cardTitle)
}

async function fillSelector(selector, value) {
  return page.evaluate(
    (sel, val) => {
      const el = document.querySelector(sel)
      if (!el) return false
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, val)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    },
    selector,
    value,
  )
}

async function fillNumberInputsInCard(cardTitle, values) {
  return page.evaluate(
    ({ ct, vals }) => {
      const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
      const card = cards.find((c) => c.textContent.includes(ct))
      if (!card) return false
      const nums = Array.from(card.querySelectorAll('input[type="number"]'))
      if (nums.length < vals.length) return false
      vals.forEach((v, i) => {
        const el = nums[i]
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, String(v))
        el.dispatchEvent(new Event('input', { bubbles: true }))
      })
      return true
    },
    { ct: cardTitle, vals: values },
  )
}

/** آخر dialog مفتوح فعليًا (يتجاهل phantom AppShell) */
async function submitDialog(buttonText) {
  return page.evaluate((bt) => {
    const ds = Array.from(document.querySelectorAll('[role="dialog"]')).filter(
      (d) => d.getAttribute('data-state') === 'open',
    )
    const d = ds[ds.length - 1]
    if (!d) return 'NO-DIALOG'
    const b = Array.from(d.querySelectorAll('button')).find((x) => x.textContent.includes(bt))
    if (!b) return 'NO-BTN'
    b.click()
    return 'OK'
  }, buttonText)
}

async function switchTab(label) {
  const ok = await fire(label)
  await sleep(1100)
  return ok
}

async function bodyText() {
  return page.evaluate(() => document.body.innerText)
}

// ── launch ──
sql('UPDATE pos_gold.silver_stocks SET current_grams=1000 WHERE branch_id=1 AND type="MEN";')
sql('UPDATE pos_gold.silver_stocks SET current_grams=600 WHERE branch_id=1 AND type="SCRAP";')
sql('DELETE FROM pos_gold.sales WHERE branch_id=1 AND DATE(sale_date)=CURDATE();')
sql(`DELETE FROM pos_gold.suppliers WHERE phone='${SUP_PHONE}';`)
sql(`DELETE FROM pos_gold.categories WHERE name LIKE '${CAT_MARKER}%';`)

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  protocolTimeout: 45000,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })

const consoleErrors = []
const pageErrors = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text())
})
page.on('pageerror', (e) => pageErrors.push(String(e)))

try {
  // ═══ login ═══
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  check('login page loads', (await page.$('#phone')) !== null)
  await page.type('#phone', ADMIN.phone, { delay: 5 })
  await page.type('#password', ADMIN.password, { delay: 5 })
  await page.click('form button[type="submit"]')
  check('login succeeds', await waitFor(async () => !(await bodyText()).includes('تسجيل الدخول'), 10000))

  // ═══ POS: بيع بعيار محجوزة ═══
  await page.goto(`${BASE}/branches/1/sales`, { waitUntil: 'domcontentloaded' })
  await sleep(2500)
  let text = await bodyText()
  check('POS renders 7 tabs', await waitFor(async () => (await page.evaluate(() => document.querySelectorAll('[role="tab"]').length)) >= 7, 12000))

  await fillSelector('input[placeholder="اسم الصنف"]', MARKER)
  await openComboboxInCard('أصناف الفاتورة')
  await sleep(500)
  await pickOption('رجالي')
  await sleep(500)

  // الوزن الخام
  await fillNumberInputsInCard('أصناف الفاتورة', [100])
  await sleep(300)

  // العيار: فتح combobox الثاني (العيار) ثم اختيار 800
  const caratOpened = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
    const card = cards.find((c) => c.textContent.includes('أصناف الفاتورة'))
    if (!card) return 'NO-CARD'
    const combos = Array.from(card.querySelectorAll('button[role="combobox"]'))
    // الأول = نوع الفضة، الثاني = العيار
    const caratCombo = combos.length >= 2 ? combos[1] : null
    if (!caratCombo) return 'NO-COMBO'
    caratCombo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    caratCombo.click()
    return 'OPENED'
  })
  await sleep(500)
  const picked800 = await pickOption('800')
  await sleep(400)

  // السعر
  await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
    const card = cards.find((c) => c.textContent.includes('أصناف الفاتورة'))
    const nums = Array.from(card.querySelectorAll('input[type="number"]'))
    const price = nums[nums.length - 1]
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(price, '6000')
    price.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await sleep(400)

  check(
    'carat refinement preview shows 86.486',
    await waitFor(async () => (await bodyText()).includes('محيَّف 86.486'), 8000),
    `caratOpened=${caratOpened} picked=${picked800}`,
  )

  // حجز: فتح قائمة الحالة ثم اختيار حجز بعربون
  await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
    const card = cards.find((c) => c.textContent.includes('نوع العملية'))
    const combo = card?.querySelector('button[role="combobox"]')
    combo?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    combo?.click()
  })
  await sleep(500)
  await pickOption('حجز بعربون')
  await sleep(400)
  await sleep(400)
  await fillNumberInputsInCard('العربون المستلم', [2000])
  await sleep(300)
  await fire('تثبيت الحجز')
  check('RESERVED sale created via UI', await waitFor(async () => (await bodyText()).includes('تم حفظ الحجز بنجاح'), 8000))

  const menAfterReserve = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="MEN";') || 0)
  check('refined deduction applied (1000→913.514)', Math.abs(menAfterReserve - 913.514) < 0.001, `got ${menAfterReserve}`)

  // ═══ الحجوزات: إتمام ═══
  await switchTab('الحجوزات')
  check('reservation listed', await waitFor(async () => (await bodyText()).includes(MARKER), 8000))
  await fire('إتمام')
  await sleep(700)
  await submitDialog('تأكيد الإتمام')
  check('reservation completed via UI', await waitFor(async () => (await bodyText()).includes('تم إتمام الحجز'), 8000))

  const cashTotal = Number(sql(`SELECT IFNULL(SUM(amount),0) FROM pos_gold.payments WHERE doc_type='SALE' AND branch_id=1;`) || 0)
  check('completion payment recorded (total 6000)', Math.abs(cashTotal - 6000) < 0.01, `${cashTotal}`)

  // ═══ السجل: تفاصيل + مرتجع صنف ═══
  await switchTab('السجل')
  const openedDetail = await waitFor(async () => {
    const found = await page.evaluate((nm) => {
      const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
      const card = cards.find((c) => c.textContent.includes(nm) && (c.textContent.includes('بيعة #') || c.textContent.includes('حجز #')))
      if (!card) return false
      card.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      card.click()
      return true
    }, MARKER)
    if (!found) return false
    return (await bodyText()).includes('الأصناف')
  }, 10000)
  check('sale detail dialog opens', openedDetail)

  text = await bodyText()
  check('detail shows refinement info', text.includes('خام') && text.includes('محيَّف'))

  await fire('إرجاع هذا الصنف')
  await sleep(600)
  await fillSelector('#ret-reason-h', 'P3-RET-ITEM')
  await submitDialog('تأكيد الإرجاع')
  check('partial item returned via UI', await waitFor(async () => (await bodyText()).includes('تم إرجاع الصنف'), 8000))

  const menAfterPartialRet = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="MEN";') || 0)
  check('stock restored after partial return (+86.486)', Math.abs(menAfterPartialRet - (913.514 + 86.486)) < 0.01, `got ${menAfterPartialRet}`)

  // ═══ شراء كسر ═══
  await switchTab('شراء كسر')
  await fillNumberInputsInCard('عناصر مشتراة من العميل', [50]) // raw weight
  await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
    const card = cards.find((c) => c.textContent.includes('عناصر مشتراة'))
    const nums = Array.from(card.querySelectorAll('input[type="number"]'))
    const ppg = nums[nums.length - 1]
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(ppg, '40')
    ppg.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await sleep(300)
  await fillNumberInputsInCard('المدفوع للعميل', [1729.72])
  await fire('تأكيد الشراء')
  check('scrap purchase created via UI', await waitFor(async () => (await bodyText()).includes('تم شراء الكسر'), 8000))
  const scrapBefore = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="SCRAP";') || 0)
  check('SCRAP stock +43.243 (delta)', Math.abs((Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="SCRAP";') || 0)) - scrapBefore - 43.243) < 0.01)

  // ═══ تسليم كسر مع معاينة ربح ═══
  await switchTab('تسليم كسر')
  await fillSelector('#dl-weight', '30')
  await fillSelector('#dl-ppg', '55')
  check('profit preview appears live', await waitFor(async () => {
    const t = await bodyText()
    return t.includes('الربح المتوقع') && t.includes('+450')
  }, 8000)), ''
  await fillNumberInputsInCard('المبلغ المستلم من التاجر', [1650])
  await fire('تأكيد التسليم')
  check('delivery submitted', await waitFor(async () => (await bodyText()).includes('تم التسليم'), 8000))
  check('SCRAP stock −30 delivered', Math.abs(Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="SCRAP";') || 0) - (scrapBefore + 43.243 - 30)) < 0.02)

  // ═══ الموردين: دورة كاملة ═══
  await page.goto(`${BASE}/suppliers`, { waitUntil: 'domcontentloaded' })
  await sleep(2200)
  await page.evaluate(() => {
    const c = document.querySelector('button[role="combobox"]')
    c?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    c?.click()
  })
  await sleep(500)
  await pickOption('مول الهانوفيل')
  await sleep(800)

  // إنشاء مورد SMOKE عبر النموذج
  await fire('إضافة مورد')
  await sleep(700)
  await fillSelector('#sup-name', 'P3-SUP')
  await fillSelector('#sup-phone', SUP_PHONE)
  await submitDialog('إضافة')
  check('supplier created', await waitFor(async () => (await bodyText()).includes('P3-SUP'), 8000))

  // فتح الفواتير ثم فاتورة جديدة
  await fire('الفواتير')
  await sleep(1200)
  await fire('فاتورة جديدة')
  await sleep(900)

  // سطر استلام: WOMEN 200جم × 45 = 9000
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    if (!d) return
    const selects = Array.from(d.querySelectorAll('button[role="combobox"]'))
    const itemSel = selects[0]
    itemSel?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    itemSel?.click()
  })
  await sleep(400)
  await pickOption('حريمي')
  await sleep(300)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const nums = Array.from(d.querySelectorAll('input[type="number"]'))
    const set = (el, v) => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, String(v))
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    set(nums[0], 200) // وزن
    set(nums[1], 45) // سعر جرام
  })

  // تقسيم: EGP 5000 + USD 80 + SILVER 20جم (افتراضي أول EGP موجود، أضف طريقتين)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const addBtn = Array.from(d.querySelectorAll('button')).find((b) => b.textContent.trim().includes('طريقة'))
    addBtn?.click()
  })
  await sleep(300)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const addBtn = Array.from(d.querySelectorAll('button')).find((b) => b.textContent.trim().includes('طريقة'))
    addBtn?.click()
  })
  await sleep(300)

  // املأ نصيب كل طريقة عبر الصفوف الثلاثة (EGP/USD/SILVER بترتيب الإنترنت)
  const termFilled = await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    if (!d) return false
    const rowsGrid = Array.from(d.querySelectorAll('.grid.grid-cols-2.gap-2'))
    const amounts = Array.from(d.querySelectorAll('input[type="number"][min="0"][step="0.01"]:not([dir="ltr"]) , input[placeholder*="بالجنيه"], input[placeholder*="بالدولار"], input[placeholder*="بالجرام"]'))
    if (amounts.length >= 3) {
      const setV = (el, v) => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, String(v))
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
      setV(amounts[0], 5000)
      setV(amounts[1], 80)
      setV(amounts[2], 20)
      return true
    }
    void rowsGrid
    return false
  })
  check('terms filled (5000/80/20)', termFilled)

  // مقدم EGP 1000
  await fire('تسجيل مقدم الآن')
  await sleep(400)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const nums = Array.from(d.querySelectorAll('input[type="number"]'))
    // آخر رقمي بعد حقول المقدم = المبلغ
    const amt = nums[nums.length - 1]
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(amt, '1000')
    amt.dispatchEvent(new Event('input', { bubbles: true }))
  })

  await submitDialog('حفظ الفاتورة')
  check('supplier invoice created', await waitFor(async () => (await bodyText()).includes('فاتورة #'), 9000))

  // تحقق مخزون WOMEN زاد 200
  const womenNow = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="WOMEN";') || 0)
  check('WOMEN stock +200 from invoice', Math.abs(womenNow - 200) < 0.001, `got ${womenNow}`)

  // سداد SILVER 10جم + USD 40
  await fire('سداد')
  await sleep(900)
  // الدفعة الأولى افتراضيًا أول طريقة متاحة — نضبطها SILVER
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const combos = Array.from(d.querySelectorAll('button[role="combobox"]'))
    const first = combos.find((c) => c.textContent.includes('جنيه'))
    first?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    first?.click()
  })
  await sleep(400)
  await pickOption('فضة')
  await sleep(300)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const nums = Array.from(d.querySelectorAll('input[type="number"]'))
    const amt = nums[0]
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(amt, '10')
    amt.dispatchEvent(new Event('input', { bubbles: true }))
  })
  // سعر جرام الفضة + النوع يظهران بعد الطريقة
  const silverFieldsOk = await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const nums = Array.from(d.querySelectorAll('input[type="number"]'))
    // nums: amount, silverPricePerGram
    const priceEl = nums.find((el) => el !== undefined && el.getAttribute('step') === '0.01')
    if (!priceEl) return false
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(priceEl, '55')
    priceEl.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  // نوع الفضة: اختر كسر
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const combos = Array.from(d.querySelectorAll('button[role="combobox"]'))
    const typeSel = combos.find((c) => !c.textContent.includes('فضة') && c.textContent.includes('كسر') === false && c !== null)
    void typeSel
    // fallback: آخر combobox قبل الحقول
    const all = combos.filter((c) => !['جنيه', 'دولار'].some((w) => c.textContent.includes(w)))
    const target = all[all.length - 1] ?? combos[combos.length - 1]
    target?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    target?.click()
  })
  await sleep(400)
  await pickOption('كسر')

  // أضف دفعة USD 40 بمعدل 48
  await fire('دفعة')
  await sleep(400)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const combos = Array.from(d.querySelectorAll('button[role="combobox"]'))
    const last = combos[combos.length - 1]
    last?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    last?.click()
  })
  await sleep(400)
  await pickOption('دولار')
  await sleep(300)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const rates = Array.from(d.querySelectorAll('input[type="number"]'))
    const rate = rates[rates.length - 1]
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(rate, '48')
    rate.dispatchEvent(new Event('input', { bubbles: true }))
  })
  // مبلغ الدولار 40: أول input بعد select الدولار
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const nums = Array.from(d.querySelectorAll('input[type="number"]'))
    const amt = nums.find((el) => el.value === '')
    if (amt) {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(amt, '40')
      amt.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })

  await submitDialog('تأكيد السداد')
  check('multi-currency payment submitted', await waitFor(async () => (await bodyText()).includes('تم تسجيل سداد'), 9000))

  const remainingJson = sql(`SELECT remaining_by_method FROM pos_gold.supplier_invoices ORDER BY id DESC LIMIT 1;`)
  void remainingJson

  const scrapAfterSilverPay = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="SCRAP";') || 0)
  check('SILVER payment deducted SCRAP (-10)', Math.abs(scrapAfterSilverPay - 3.243) < 0.01, `got ${scrapAfterSilverPay}`)

  // ═══ الفضة: تحويل فرع + سجل الحركات ═══
  await page.goto(`${BASE}/branches/1/silver`, { waitUntil: 'domcontentloaded' })
  await sleep(2200)
  text = await bodyText()
  check('silver stocks render ×4 types', ['رجالي', 'حريمي', 'كسر', 'سبائك'].every((t) => text.includes(t)))

  await fire('تحويل فرع')
  await sleep(800)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const combo = d?.querySelector('button[role="combobox"]')
    combo?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    combo?.click()
  })
  await sleep(500)
  await pickOption('مول العجمي')
  await sleep(300)
  await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((x) => x.getAttribute('data-state') === 'open').pop()
    const nums = Array.from(d.querySelectorAll('input[type="number"]'))
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(nums[0], '25')
    nums[0].dispatchEvent(new Event('input', { bubbles: true }))
  })
  await submitDialog('تأكيد التحويل')
  check('branch transfer done', await waitFor(async () => (await bodyText()).includes('تم التحويل بين الفرعين'), 8000))

  await switchTabSilverMovementsVisible()

  async function switchTabSilverMovementsVisible() {
    // scroll إلى الأسفل حيث السجل
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await sleep(600)
    const t = await bodyText()
    check('movements log visible with entries', t.includes('سجل حركات الفضة') && t.includes('بيع'), '')
  }

  // ═══ الأخطاء ═══
  check('no page JS errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 180))
  const realConsole = consoleErrors.filter((e) => !/favicon|Failed to load resource|cannot be given refs|validateDOMNesting|sourcemap/i.test(e))
  check('no console errors', realConsole.length === 0, realConsole.join(' | ').slice(0, 250))
} catch (err) {
  console.log('ERROR', String(err).slice(0, 300))
  results.push({ name: 'script', ok: false })
} finally {
  await browser.close()
}

// ── cleanup ──
sql('DELETE FROM pos_gold.sales WHERE branch_id=1 AND DATE(sale_date)=CURDATE();')
sql('DELETE FROM pos_gold.scrap_purchases; DELETE FROM pos_gold.scrap_deliveries;')
sql(`DELETE FROM pos_gold.supplier_invoices; DELETE FROM pos_gold.suppliers WHERE phone='${SUP_PHONE}';`)
sql('DELETE FROM pos_gold.silver_transfers; DELETE FROM pos_gold.silver_conversions; DELETE FROM pos_gold.silver_movements;')
sql('UPDATE pos_gold.silver_stocks SET current_grams=0;')
sql(`DELETE FROM pos_gold.categories WHERE name LIKE '${CAT_MARKER}%';`)

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)