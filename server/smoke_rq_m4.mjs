import puppeteer from 'puppeteer-core'
import bcrypt from 'bcryptjs'
import { execFileSync } from 'child_process'
import { appendFileSync } from 'node:fs'

const BASE = 'http://localhost:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const ADMIN_PHONE = '01129998877'
const ADMIN_PASS = 'SmokeAdmin99!'
const BRANCH_NAME = 'SMOKE-SUP-BRANCH'
const SUP_1 = 'SMOKE-SUP-1'
const SUP_2 = 'SMOKE-SUP-2'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function log(msg) {
  console.log(msg)
  appendFileSync('smoke_m4.log', `${new Date().toISOString()} ${msg}\n`)
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT ' + label)), ms)),
  ])
}

async function clickButtonWithText(text) {
  const btns = await page.$$('button')
  for (const b of btns) {
    const t = await page.evaluate((el) => el.textContent, b)
    if (t && t.includes(text)) {
      await b.click()
      return true
    }
  }
  return false
}

async function clickButtonIn(handle, text) {
  const btns = await handle.$$('button')
  for (const b of btns) {
    const t = await page.evaluate((el) => el.textContent, b)
    if (t && t.includes(text)) {
      await b.click()
      return true
    }
  }
  return false
}

async function pickOptionGlobal(optionText) {
  await sleep(400)
  const opts = await page.$$('[role="option"]')
  for (const o of opts) {
    const t = await page.evaluate((el) => el.textContent, o)
    if (t && t.trim() === optionText) {
      await o.click()
      return true
    }
  }
  return false
}

async function fillInputIn(handle, placeholder, text) {
  return handle.evaluate(
    (root, ph, val) => {
      const input = root.querySelector('input[placeholder="' + ph + '"]')
      if (!input) return false
      const proto =
        input instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, val)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    },
    placeholder,
    text,
  )
}

function mysqlRaw(statement) {
  return execFileSync(MYSQL, ['-uroot', '-padmin', '-N', '-e', statement], { stdio: 'pipe' }).toString().trim()
}

function sql(statement) {
  try {
    execFileSync(MYSQL, ['-uroot', '-padmin', '-e', statement], { stdio: 'pipe' })
  } catch {
    /* ignore */
  }
}

// ---- seed temp admin + temp branch ----
const hash = await bcrypt.hash(ADMIN_PASS, 10)
sql(
  'INSERT INTO pos_gold.users (phone, password_hash, name, role, is_active, updated_at) VALUES ("' +
    ADMIN_PHONE + '", "' + hash + '", "SmokeAdmin", "ADMIN", 1, NOW());',
)
const bId = Number(
  mysqlRaw('INSERT INTO pos_gold.branches (name, updated_at) VALUES ("' + BRANCH_NAME + '", NOW()); SELECT LAST_INSERT_ID();')
    .split('\n').filter(Boolean).pop(),
)
console.log('temp branch:', bId)

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok: Boolean(ok), extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  [${extra}]` : ''}`)
}

const browser = await withTimeout(
  puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    protocolTimeout: 30000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  }),
  60000,
  'browser launch',
)
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })

const consoleErrors = []
const pageErrors = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text())
})
page.on('pageerror', (e) => pageErrors.push(String(e)))

try {
  // ---- login ----
  log('STEP login')
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  check('login page loads', (await page.$('#phone')) !== null)
  await page.type('#phone', ADMIN_PHONE, { delay: 5 })
  await page.type('#password', ADMIN_PASS, { delay: 5 })
  await page.click('form button[type="submit"]')
  await sleep(2500)
  check('login succeeds', !page.url().includes('/login'), page.url())

  // ---- suppliers page renders ----
  log('STEP render')
  await page.goto(`${BASE}/suppliers`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(2000)
  let text = await page.evaluate(() => document.body.innerText)
  check('suppliers page renders', text.includes('الموردين'), '')
  check('add supplier button', text.includes('إضافة مورد'), '')

  // ---- create supplier ----
  log('STEP create supplier')
  await clickButtonWithText('إضافة مورد')
  await sleep(800)
  let dlg = (await page.$$('[role="dialog"]')).pop()
  check('create dialog opens', Boolean(dlg), '')
  await fillInputIn(dlg, 'مثال: شركة النور للفضة', SUP_1)
  await fillInputIn(dlg, 'مثال: 01000000000', '01012345678')
  await clickButtonIn(dlg, 'إضافة')
  await sleep(2000)
  text = await page.evaluate(() => document.body.innerText)
  check('create supplier toast + list', text.includes('تمت إضافة المورد') && text.includes(SUP_1), '')

  // ---- edit supplier ----
  log('STEP edit supplier')
  const cards = await page.$$('[data-slot="card"]')
  let targetCard = null
  for (const c of cards) {
    const t = await page.evaluate((el) => el.textContent, c)
    if (t && t.includes(SUP_1)) { targetCard = c; break }
  }
  if (targetCard) {
    const cardBtns = await targetCard.$$('button')
    await cardBtns[0].click()
    await sleep(800)
    dlg = (await page.$$('[role="dialog"]')).pop()
    await fillInputIn(dlg, 'مثال: شركة النور للفضة', SUP_2)
    await clickButtonIn(dlg, 'حفظ')
    await sleep(2000)
    text = await page.evaluate(() => document.body.innerText)
    check('edit supplier toast + name', text.includes('تم تعديل المورد') && text.includes(SUP_2), '')
  } else {
    check('supplier card found', false, 'card not located')
  }

  // ---- add invoice ----
  log('STEP add invoice')
  let supCard = null
  const cardsA = await page.$$('[data-slot="card"]')
  for (const c of cardsA) {
    const t = await page.evaluate((el) => el.textContent, c)
    if (t && t.includes(SUP_2)) { supCard = c; break }
  }
  if (!supCard) {
    check('supplier card for invoice', false, 'card not located')
  } else {
    check('supplier card for invoice', true, '')
    await clickButtonIn(supCard, 'إضافة فاتورة')
    await sleep(800)
    dlg = (await page.$$('[role="dialog"]')).pop()
    check('invoice dialog opens', Boolean(dlg), '')
    await clickButtonIn(dlg, 'اختر الفرع')
    const pickedBranch = await pickOptionGlobal(BRANCH_NAME)
    check('invoice branch picker', pickedBranch, '')
    await fillInputIn(dlg, 'الوزن بالجرام', '50')
    await fillInputIn(dlg, 'سعر الجرام', '2000')
    await clickButtonIn(dlg, 'إضافة طريقة سداد')
    await sleep(400)
    await fillInputIn(dlg, 'المبلغ', '50000')
    await clickButtonIn(dlg, 'حفظ الفاتورة')
    await sleep(2500)
    text = await page.evaluate(() => document.body.innerText)
    check('invoice create toast', text.includes('تمت إضافة الفاتورة'), '')
  }

// ---- view invoices + add payment ----
  log('STEP invoices + payment')
  await sleep(1500) // let suppliers refetch (from invoice invalidation) settle
  const domClick = (label) =>
    page.evaluate((l) => {
      const btns = Array.from(document.querySelectorAll('button'))
      const b = btns.find((el) => el.textContent.includes(l))
      if (b) { b.click(); return true }
      return false
    }, label)
  const domClickInCard = (supName, label) =>
    page.evaluate(
      ({ sup, lab }) => {
        const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
        const card = cards.find((c) => c.textContent.includes(sup))
        if (!card) return 'no-card'
        const btn = Array.from(card.querySelectorAll('button')).find((b) => b.textContent.includes(lab))
        if (!btn) return 'no-btn'
        btn.click()
        return 'clicked'
      },
      { sup: supName, lab: label },
    )
  const viewed = await domClickInCard(SUP_2, 'تفقد الفواتير')
  log('view invoices clicked: ' + viewed)
  let invOpen = false
  for (let i = 0; i < 10 && !invOpen; i++) {
    await sleep(300)
    invOpen = await page.evaluate(
      () => Array.from(document.querySelectorAll('[role="dialog"]')).filter((d) => d.textContent.includes('فواتير المورد')).length > 0,
    )
  }
  check('invoices dialog opens', invOpen, '')
  const dlgText = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="dialog"]'))
      .find((d) => d.textContent.includes('فواتير المورد'))
      ?.textContent ?? '',
  )
  check('invoices dialog shows invoice', dlgText.includes('فاتورة #'), '')

  await domClick('إضافة دفعة')
  await sleep(1200)
  await domClick('إضافة طريقة دفع')
  await sleep(600)
  // pick payment method EGP in the payment dialog (Radix Select)
  const methodPicked = await page.evaluate(() => {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
    const payDlg = dialogs.find((d) => d.textContent.includes('إضافة طريقة دفع'))
    if (!payDlg) return 'no-dialog'
    const trig = Array.from(payDlg.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-expanded') === 'false' && b.getAttribute('data-state') === 'closed',
    )
    if (!trig) return 'no-trigger'
    trig.click()
    return 'open'
  })
  await sleep(600)
  const optionPicked = await page.evaluate(() => {
    const opt = Array.from(document.querySelectorAll('[role="option"]')).find(
      (o) => o.textContent.trim() === 'جنيه مصري',
    )
    if (!opt) return false
    opt.click()
    return true
  })
  log('method select: ' + methodPicked + ' option: ' + optionPicked)
  await sleep(600)
  await page.evaluate(() => {
    const inp = document.querySelector('input[placeholder="المبلغ"]')
    if (!inp) return false
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, '50000')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  await sleep(300)
  await domClick('إضافة الدفعة')
  await sleep(2500)
  text = await page.evaluate(() => document.body.innerText)
  check('payment toast + invoice paid', text.includes('تمت إضافة الدفعة') && text.includes('مدفوعة'), '')
  await page.keyboard.press('Escape')
  await sleep(800)
  await page.keyboard.press('Escape')
  await sleep(800)

  // ---- delete supplier (soft, has invoices) ----
  log('STEP delete supplier')
  const cards2 = await page.$$('[data-slot="card"]')
  let deleteHandled = false
  for (const c of cards2) {
    const t = await page.evaluate((el) => el.textContent, c)
    if (t && t.includes(SUP_2)) {
      const cardBtns = await c.$$('button')
      await cardBtns[1].click()
      await sleep(1200)
      const clickedInkha = await clickButtonWithText('إخفاء')
      const clickedHard = clickedInkha ? false : await clickButtonWithText('حذف نهائي')
      log('confirm: إخفاء=' + clickedInkha + ' حذف نهائي=' + clickedHard)
      await sleep(2500)
      text = await page.evaluate(() => document.body.innerText)
      check(
        'delete toast',
        text.includes('تم إخفاء المورد') || text.includes('تم حذف المورد'),
        '',
      )
      check('supplier removed from list', !text.includes(SUP_2), '')
      deleteHandled = true
      break
    }
  }
  check('delete card found', deleteHandled, '')

  check('no page JS errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 200))
  const realConsoleErrors = consoleErrors.filter(
    (e) => !/favicon|Failed to load resource|cannot be given refs|validateDOMNesting/.test(e),
  )
  check('no console errors', realConsoleErrors.length === 0, realConsoleErrors.join(' | ').slice(0, 300))
} catch (err) {
  console.log('ERROR', String(err))
  results.push({ name: 'script', ok: false, extra: String(err) })
} finally {
  await browser.close()
}

// ---- cleanup (each statement isolated so one failure can't abort the rest) ----
const cleanBranch = bId
sql(
  'DELETE FROM pos_gold.supplier_payments WHERE invoice_id IN (SELECT id FROM pos_gold.supplier_invoices WHERE branch_id=' + cleanBranch + ');',
)
sql(
  'DELETE FROM pos_gold.supplier_invoice_items WHERE invoice_id IN (SELECT id FROM pos_gold.supplier_invoices WHERE branch_id=' + cleanBranch + ');',
)
sql(
  'DELETE FROM pos_gold.supplier_invoice_terms WHERE invoice_id IN (SELECT id FROM pos_gold.supplier_invoices WHERE branch_id=' + cleanBranch + ');',
)
sql('DELETE FROM pos_gold.supplier_invoices WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.suppliers WHERE name LIKE "SMOKE-SUP%";')
sql('DELETE FROM pos_gold.silver_logs WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.silver_purchases WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.branch_bullions WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.branch_silver WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.branches WHERE id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.users WHERE phone="' + ADMIN_PHONE + '";')

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)