import puppeteer from 'puppeteer-core'
import bcrypt from 'bcryptjs'
import { execFileSync } from 'child_process'
import { appendFileSync } from 'node:fs'

const BASE = 'http://localhost:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const ADMIN_PHONE = '01129998877'
const ADMIN_PASS = 'SmokeAdmin99!'
const BR_NAME_1 = 'SMOKE-FINAL-BRANCH'
const BR_NAME_2 = 'SMOKE-FINAL-BRANCH-2'
const CAT_NAME_1 = 'SMOKE-FINAL-CAT'
const CAT_NAME_2 = 'SMOKE-FINAL-CAT-2'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function log(msg) {
  console.log(msg)
  appendFileSync('smoke_final.log', `${new Date().toISOString()} ${msg}\n`)
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT ' + label)), ms)),
  ])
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

const hash = await bcrypt.hash(ADMIN_PASS, 10)
sql(
  'INSERT INTO pos_gold.users (phone, password_hash, name, role, is_active, updated_at) VALUES ("' +
    ADMIN_PHONE + '", "' + hash + '", "SmokeAdmin", "ADMIN", 1, NOW());',
)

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

const domClickButtonWithText = (text) =>
  page.evaluate((t) => {
    const b = Array.from(document.querySelectorAll('button')).find((el) => el.textContent.includes(t))
    if (b) { b.click(); return true }
    return false
  }, text)

const domClickInCard = (cardText, label) =>
  page.evaluate(
    ({ ct, lab }) => {
      const cards = Array.from(document.querySelectorAll('[data-slot="card"]'))
      const card = cards.find((c) => c.textContent.includes(ct))
      if (!card) return 'no-card'
      if (lab === 'EDIT') {
        const btn = card.querySelector('button')
        if (btn) { btn.click(); return 'clicked' }
        return 'no-btn'
      }
      if (lab === 'DELETE') {
        const btns = card.querySelectorAll('button')
        if (btns.length > 1) { btns[1].click(); return 'clicked' }
        return 'no-btn'
      }
      const btn = Array.from(card.querySelectorAll('button')).find((b) => b.getAttribute('aria-label')?.includes(lab))
      if (btn) { btn.click(); return 'clicked' }
      return 'no-btn'
    },
    { ct: cardText, lab: label },
  )

async function fillBySelector(selector, value) {
  return page.evaluate(
    (sel, val) => {
      const el = document.querySelector(sel)
      if (!el) return false
      const proto = el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    },
    selector,
    value,
  )
}

const domClickAria = (prefix, name) =>
  page.evaluate(
    ({ p, n }) => {
      const b = Array.from(document.querySelectorAll('button')).find((el) =>
        el.getAttribute('aria-label')?.includes(p + n),
      )
      if (b) { b.click(); return true }
      return false
    },
    { p: prefix, n: name },
  )

const clickSubmitInDialog = (text) =>
  page.evaluate((t) => {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
    const open = dialogs[dialogs.length - 1]
    if (!open) return false
    const b = Array.from(open.querySelectorAll('button')).find((el) => el.textContent.includes(t))
    if (b) { b.click(); return true }
    return false
  }, text)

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

  // ================= branches =================
  log('STEP branches')
  await page.goto(`${BASE}/branches`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(2500)
  let text = await page.evaluate(() => document.body.innerText)
  check('branches page renders', text.includes('الفروع'), '')

  // create
  await domClickButtonWithText('إضافة فرع')
  await sleep(800)
  const created = await fillBySelector('#branch-name', BR_NAME_1)
  await clickSubmitInDialog('إنشاء')
  await sleep(2200)
  text = await page.evaluate(() => document.body.innerText)
  check('branch create toast + list', created && text.includes('تم إنشاء الفرع') && text.includes(BR_NAME_1), '')

  // edit
  const editRes = await domClickInCard(BR_NAME_1, 'EDIT')
  await sleep(800)
  const filledEdit = await fillBySelector('#branch-name', BR_NAME_2)
  await clickSubmitInDialog('حفظ')
  await sleep(2200)
  text = await page.evaluate(() => document.body.innerText)
  check('branch edit toast + name', editRes === 'clicked' && filledEdit && text.includes('تم تعديل الفرع') && text.includes(BR_NAME_2), '')

  // delete
  const delRes = await domClickInCard(BR_NAME_2, 'DELETE')
  await sleep(800)
  const delClicked = await clickSubmitInDialog('حذف نهائي')
  await sleep(2500)
  text = await page.evaluate(() => document.body.innerText)
  check('branch delete toast + removed', delRes === 'clicked' && delClicked && text.includes('تم حذف الفرع') && !text.includes(BR_NAME_2), '')

  // ================= catalog =================
  log('STEP catalog')
  await page.goto(`${BASE}/catalog`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(2500)
  text = await page.evaluate(() => document.body.innerText)
  check('catalog page renders', text.includes('الأنواع والأصناف'), '')

  // create category (ITEM, first type)
  await domClickButtonWithText('إضافة')
  await sleep(800)
  let dlg = (await page.$$('[role="dialog"]')).pop()
  await fillBySelector('input[placeholder="مثال: أسورة"]', CAT_NAME_1)
  const trig = await page.evaluate(() => {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
    const d = dialogs[dialogs.length - 1]
    if (!d) return false
    const t = Array.from(d.querySelectorAll('button')).find((b) => b.textContent.includes('اختر الفئة'))
    if (t) { t.click(); return true }
    return false
  })
  await sleep(600)
  const typePicked = await page.evaluate(() => {
    const opts = Array.from(document.querySelectorAll('[role="option"]'))
    const o = opts[0]
    if (o) { o.click(); return true }
    return false
  })
  await sleep(400)
  await clickSubmitInDialog('إضافة')
  await sleep(2200)
  text = await page.evaluate(() => document.body.innerText)
  check('category create toast + list', Boolean(trig) && typePicked && text.includes('تمت الإضافة') && text.includes(CAT_NAME_1), '')

  // edit category
  const catEdit = await domClickAria('تعديل اسم ', CAT_NAME_1)
  await sleep(800)
  const filledCat = await fillBySelector('input[placeholder="الاسم الجديد"]', CAT_NAME_2)
  await clickSubmitInDialog('حفظ الاسم')
  await sleep(2200)
  text = await page.evaluate(() => document.body.innerText)
  check('category edit toast + name', catEdit && filledCat && text.includes('تم تعديل الاسم') && text.includes(CAT_NAME_2), '')

  // delete category
  const catDel = await domClickAria('حذف ', CAT_NAME_2)
  await sleep(800)
  const catDelClicked = await clickSubmitInDialog('تأكيد الحذف')
  await sleep(2500)
  text = await page.evaluate(() => document.body.innerText)
  check('category delete toast', catDel && catDelClicked && text.includes(`تم حذف «${CAT_NAME_2}»`), '')
  await sleep(4500) // let the toast expire
  text = await page.evaluate(() => document.body.innerText)
  check('category removed from list', !text.includes(CAT_NAME_2), '')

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

// ---- cleanup ----
sql('DELETE FROM pos_gold.categories WHERE name LIKE "SMOKE-FINAL%";')
sql('DELETE FROM pos_gold.branches WHERE name LIKE "SMOKE-FINAL%";')
sql('DELETE FROM pos_gold.users WHERE phone="' + ADMIN_PHONE + '";')

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)