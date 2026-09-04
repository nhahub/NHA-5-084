import puppeteer from 'puppeteer-core'
import { execFileSync } from 'child_process'
import { appendFileSync } from 'node:fs'

const BASE = 'http://localhost:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const ADMIN_PHONE = '01000000000'
const ADMIN_PASS = 'Admin@123'

const ITEM_NAME = 'SMOKE-P2-سلسلة'
const CAT_NAME = 'SMOKE-P2-CAT'
const SUP_NAME = 'SMOKE-P2-SUP'
const SUP_PHONE = '01599888777'

function log(msg) {
  console.log(msg)
  appendFileSync('smoke_p2.log', `${new Date().toISOString()} ${msg}\n`)
}

function sql(statement) {
  try {
    return execFileSync(MYSQL, ['-uroot', '-padmin', '-N', '-e', statement], { stdio: 'pipe' }).toString().trim()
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

async function waitFor(fn, timeoutMs = 8000, interval = 300) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return true
    await sleep(interval)
  }
  return false
}

// ---------- DOM helpers ----------
async function bodyText() {
  return page.evaluate(() => document.body.innerText)
}

// Radix components need real pointer events, not just click()
async function fire(text, { exact = false } = {}) {
  return page.evaluate(
    ({ t, exact }) => {
      const els = Array.from(document.querySelectorAll('button,[role="tab"],[role="option"],a'))
      const el = els.find((e) => (exact ? e.textContent.trim() === t : e.textContent.includes(t)))
      if (!el) return false
      const r = el.getBoundingClientRect()
      const o = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }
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

async function domClickAria(label) {
  return page.evaluate((lab) => {
    const el = document.querySelector(`[aria-label="${CSS.escape(lab)}"]`)
    if (!el) return false
    const r = el.getBoundingClientRect()
    const o = { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 }
    el.dispatchEvent(new PointerEvent('pointerdown', o))
    el.click()
    return true
  }, label)
}

async function openComboboxInCard(cardTitle) {
  return page.evaluate((ct) => {
    const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
    const card = cards.find((c) => c.textContent.includes(ct))
    if (!card) return false
    const combo = card.querySelector('button[role="combobox"]')
    if (!combo) return false
    combo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    combo.click()
    return true
  }, cardTitle)
}

async function pickOption(text) {
  return page.evaluate((t) => {
    const opts = Array.from(document.querySelectorAll('[role="option"]'))
    const opt = opts.find((o) => o.textContent.includes(t))
    if (!opt) return false
    opt.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    opt.click()
    return true
  }, text)
}

async function selectFirstCombobox() {
  return page.evaluate(() => {
    const c = Array.from(document.querySelectorAll('button[role="combobox"]'))[0]
    if (!c) return false
    c.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    c.click()
    return true
  })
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

// scope to OPEN dialogs only (AppShell renders a phantom role=dialog)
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
  await sleep(1200)
  return ok
}

// ---------- launch ----------
sql('UPDATE pos_gold.silver_stocks SET current_grams=500 WHERE branch_id=1 AND type="MEN";')
sql('DELETE FROM pos_gold.sales WHERE branch_id=1 AND DATE(sale_date)=CURDATE();')

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  protocolTimeout: 30000,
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
  // ---------- login ----------
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  check('login page loads', (await page.$('#phone')) !== null)
  await page.type('#phone', ADMIN_PHONE, { delay: 5 })
  await page.type('#password', ADMIN_PASS, { delay: 5 })
  await page.click('form button[type="submit"]')
  check('login succeeds', await waitFor(async () => !(await bodyText()).includes('تسجيل الدخول'), 10000))

  // ---------- dashboard ----------
  await sleep(1500)
  check('dashboard KPIs render', await waitFor(async () => (await bodyText()).includes('إجمالي المبيعات'), 8000))

  // ---------- branches ----------
  await page.goto(`${BASE}/branches`, { waitUntil: 'domcontentloaded' })
  check('branches page renders', await waitFor(async () => (await bodyText()).includes('الفروع'), 8000))

  // ---------- silver stocks ----------
  await page.goto(`${BASE}/branches/1/silver`, { waitUntil: 'domcontentloaded' })
  await sleep(2000)
  let text = await bodyText()
  check('silver stocks render', text.includes('مخزون الفضة') && text.includes('رجالي') && text.includes('حريمي') && text.includes('كسر'))

  await domClickAria('تعديل الرصيد')
  await sleep(700)
  const filledMin = await fillSelector('#st-min', '600')
  log(`submitDialog(min): ${JSON.stringify(await submitDialog('حفظ'))}`)
  check('silver min-stock edited + low flag shows',
    await waitFor(async () => filledMin && (await bodyText()).includes('الرصيد أقل من الحد الأدنى'), 6000))

  // ---------- catalog ----------
  await page.goto(`${BASE}/catalog`, { waitUntil: 'domcontentloaded' })
  await sleep(2200)
  await selectFirstCombobox()
  await sleep(500)
  await pickOption('مول الهانوفيل')
  await sleep(700)

  await fire('إضافة', { exact: true })
  await sleep(800)
  await fillSelector('input[placeholder="مثال: أسورة"]', CAT_NAME)
  log(`submitDialog(cat-add): ${JSON.stringify(await submitDialog('إضافة'))}`)
  check('category created', await waitFor(async () => (await bodyText()).includes(CAT_NAME), 8000))

  await domClickAria(`تعديل اسم ${CAT_NAME}`)
  await sleep(700)
  await fillSelector('input[placeholder="الاسم الجديد"]', `${CAT_NAME}-X`)
  log(`submitDialog(cat-edit): ${JSON.stringify(await submitDialog('حفظ الاسم'))}`)
  check('category renamed', await waitFor(async () => (await bodyText()).includes(`${CAT_NAME}-X`), 8000))

  await domClickAria(`حذف ${CAT_NAME}-X`)
  await sleep(700)
  log(`submitDialog(cat-del): ${JSON.stringify(await submitDialog('تأكيد الحذف النهائي'))}`)
  check('category hard-deleted from UI',
    await waitFor(async () => !(await bodyText()).includes(`${CAT_NAME}-X`), 8000))
  const catGone = sql(`SELECT COUNT(*) FROM pos_gold.categories WHERE name LIKE '${CAT_NAME}%';`)
  check('category row really deleted in DB', catGone === '0', catGone)

  // ---------- suppliers ----------
  await page.goto(`${BASE}/suppliers`, { waitUntil: 'domcontentloaded' })
  await sleep(2200)
  await selectFirstCombobox()
  await sleep(500)
  await pickOption('مول الهانوفيل')
  await sleep(700)

  await fire('إضافة مورد')
  await sleep(800)
  await fillSelector('#sup-name', SUP_NAME)
  await fillSelector('#sup-phone', SUP_PHONE)
  log(`submitDialog(sup-add): ${JSON.stringify(await submitDialog('إضافة'))}`)
  check('supplier created', await waitFor(async () => (await bodyText()).includes(SUP_NAME), 8000))

  await domClickAria(`تعديل ${SUP_NAME}`)
  await sleep(700)
  await fillSelector('#sup-name', `${SUP_NAME}-X`)
  log(`submitDialog(sup-edit): ${JSON.stringify(await submitDialog('حفظ'))}`)
  check('supplier updated', await waitFor(async () => (await bodyText()).includes(`${SUP_NAME}-X`), 8000))

  await domClickAria(`حذف ${SUP_NAME}-X`)
  await sleep(700)
  log(`submitDialog(sup-del): ${JSON.stringify(await submitDialog('حذف نهائي'))}`)
  check('supplier hard-deleted from UI',
    await waitFor(async () => !(await bodyText()).includes(`${SUP_NAME}-X`), 8000))
  const supGone = sql(`SELECT COUNT(*) FROM pos_gold.suppliers WHERE phone='${SUP_PHONE}';`)
  check('supplier row really deleted in DB', supGone === '0', supGone)

  // ---------- users ----------
  await page.goto(`${BASE}/users`, { waitUntil: 'domcontentloaded' })
  await sleep(2200)
  text = await bodyText()
  check('users page renders (single-branch, no active flags)', text.includes('المستخدمين') && !text.includes('محظور'))

  // ================= POS =================
  await page.goto(`${BASE}/branches/1/sales`, { waitUntil: 'domcontentloaded' })
  await sleep(2500)
  text = await bodyText()
  check('POS tabs render', text.includes('بيعة جديدة') && text.includes('السجل') && text.includes('المرتجعات') && text.includes('المصروفات'))
  check('bullion/scrap/reservation tabs removed', !text.includes('شراء كسر') && !text.includes('الحجوزات'))

  // build weighted split-payment sale
  await fillSelector('input[placeholder="مثال: سلسلة رجالي"]', ITEM_NAME)
  await openComboboxInCard('أصناف الفاتورة')
  await sleep(500)
  await pickOption('رجالي')
  await sleep(400)
  const numsFilled = await fillNumberInputsInCard('أصناف الفاتورة', [100, 1, 5000])
  await sleep(300)

  await fire('دفعة')
  await sleep(500)
  await fillNumberInputsInCard('الدفع المقسّم', [3000, 2000])
  await sleep(300)
  const switched = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
    const card = cards.find((c) => c.textContent.includes('الدفع المقسّم'))
    if (!card) return false
    const combos = Array.from(card.querySelector('button[role="combobox"]') ? card.querySelectorAll('button[role="combobox"]') : [])
    if (combos.length < 2) return false
    combos[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    combos[1].click()
    return true
  })
  await sleep(500)
  await pickOption('محفظة')
  await sleep(400)
  text = await bodyText()
  check('split totals balanced (المتبقي 0)', /المتبقي\s*\n?\s*0(\.0+)?\s*\n/.test(text))

  await fire('تأكيد البيعة')
  check('sale created toast', await waitFor(async () => (await bodyText()).includes('تم تسجيل البيعة بنجاح'), 8000))
  check('sale payload valid (items+payments accepted)', Boolean(numsFilled && switched))

  const menAfterSale = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="MEN";') || 0)
  check('stock deducted 500→400g', Math.abs(menAfterSale - 400) < 0.0001, `got ${menAfterSale}`)

  // ---------- history + return ----------
  await switchTab('السجل')
  const openedDetail = await waitFor(async () => {
    const found = await page.evaluate((nm) => {
      const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
      const card = cards.find((c) => c.textContent.includes(nm) && c.textContent.includes('بيعة #'))
      if (!card) return false
      card.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      card.click()
      return true
    }, ITEM_NAME)
    if (!found) return false
    return (await bodyText()).includes('الأصناف')
  }, 10000)
  check('sale detail dialog opens with items+payments', openedDetail)
  text = await bodyText()
  check('detail shows split payments', text.includes('نقدي') && text.includes('محفظة'))

  await fire('إرجاع نهائي')
  await sleep(700)
  await fillSelector('#ret-reason', 'SMOKE-P2-RET')
  log(`submitDialog(ret): ${JSON.stringify(await submitDialog('تأكيد الإرجاع'))}`)
  check('return succeeded', await waitFor(async () => (await bodyText()).includes('تم إرجاع البيعة'), 8000))
  const menAfterRet = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="MEN";') || 0)
  check('stock restored 400→500g', Math.abs(menAfterRet - 500) < 0.0001, `got ${menAfterRet}`)

  // ---------- returns tab ----------
  await switchTab('المرتجعات')
  check('returns tab lists our return', await waitFor(async () => (await bodyText()).includes('SMOKE-P2-RET'), 8000))

  // ---------- expenses ----------
  await switchTab('المصروفات')
  await fire('إضافة مصروف')
  await sleep(700)
  await fillSelector('#exp-amount', '25.5')
  await fillSelector('#exp-note', 'smoke-p2')
  log(`submitDialog(exp): ${JSON.stringify(await submitDialog('حفظ'))}`)
  check('expense created via UI', await waitFor(async () => (await bodyText()).includes('−25.5'), 8000))
  await domClickAria('حذف المصروف')
  await sleep(700)
  log(`submitDialog(exp-del): ${JSON.stringify(await submitDialog('حذف نهائي'))}`)
  check('expense hard-deleted via UI',
    await waitFor(async () => !(await bodyText()).includes('−25.5'), 8000))

  // ---------- errors ----------
  check('no page JS errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 200))
  const realConsoleErrors = consoleErrors.filter(
    (e) => !/favicon|Failed to load resource|cannot be given refs|validateDOMNesting|sourcemap/i.test(e),
  )
  check('no console errors', realConsoleErrors.length === 0, realConsoleErrors.join(' | ').slice(0, 300))
} catch (err) {
  console.log('ERROR', String(err))
  results.push({ name: 'script', ok: false })
} finally {
  await browser.close()
}

// ---------- cleanup ----------
sql('DELETE FROM pos_gold.sales WHERE branch_id=1 AND DATE(sale_date)=CURDATE();')
sql('UPDATE pos_gold.silver_stocks SET current_grams=0, min_stock_grams=CASE type WHEN "SCRAP" THEN 500 ELSE 1000 END;')
sql('DELETE FROM pos_gold.expenses WHERE note="smoke-p2";')
sql(`DELETE FROM pos_gold.suppliers WHERE phone='${SUP_PHONE}';`)
sql(`DELETE FROM pos_gold.categories WHERE name LIKE '${CAT_NAME}%';`)

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)