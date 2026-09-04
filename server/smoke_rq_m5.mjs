import puppeteer from 'puppeteer-core'
import bcrypt from 'bcryptjs'
import { execFileSync } from 'child_process'
import { appendFileSync } from 'node:fs'

const BASE = 'http://localhost:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const ADMIN_PHONE = '01129998877'
const ADMIN_PASS = 'SmokeAdmin99!'
const BRANCH_NAME = 'SMOKE-DASH-BRANCH'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function log(msg) {
  console.log(msg)
  appendFileSync('smoke_m5.log', `${new Date().toISOString()} ${msg}\n`)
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
const realBranchId = Number(mysqlRaw('SELECT id FROM pos_gold.branches WHERE id <> ' + bId + ' ORDER BY id LIMIT 1;'))
log('temp branch: ' + bId + ' real branch: ' + realBranchId)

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
let summaryReqs = 0
let trendReqs = 0
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text())
})
page.on('pageerror', (e) => pageErrors.push(String(e)))
page.on('request', (r) => {
  const u = r.url()
  if (u.includes('/api/dashboard/summary')) summaryReqs++
  if (u.includes('/api/dashboard/trend')) trendReqs++
})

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

  // ---- dashboard renders ----
  log('STEP dashboard render')
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(3500)
  let text = await page.evaluate(() => document.body.innerText)
  check('dashboard renders', text.includes('لوحة التحكم'), '')
  check('KPI sales present', text.includes('إجمالي المبيعات'), '')
  check('KPI expenses present', text.includes('المصروفات'), '')
  check('trend section present', text.includes('اتجاه المبيعات'), '')
  check('initial summary request', summaryReqs >= 1, 'summaryReqs=' + summaryReqs)
  check('initial trend request', trendReqs >= 1, 'trendReqs=' + trendReqs)

  // branch filter select options include the temp branch
  const optText = await page.evaluate(() => {
    const sel = document.querySelector('select[aria-label="اختيار الفرع"]')
    return sel ? Array.from(sel.options).map((o) => o.textContent) : []
  })
  check('branch select lists temp branch', optText.includes(BRANCH_NAME), JSON.stringify(optText))

  // ---- period switch triggers refetch ----
  log('STEP period switch')
  const periodClicked = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'))
    const b = btns.find((el) => el.textContent.includes('اليوم'))
    if (b) { b.click(); return true }
    return false
  })
  await sleep(2000)
  check('period switch click', periodClicked, '')
  check('period switch refetch', summaryReqs >= 2, 'summaryReqs=' + summaryReqs)

  // ---- branch switch triggers refetch ----
  log('STEP branch switch')
  const branchSet = await page.evaluate(
    (id) => {
      const sel = document.querySelector('select[aria-label="اختيار الفرع"]')
      if (!sel) return false
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
      setter.call(sel, String(id))
      sel.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    },
    realBranchId,
  )
  await sleep(2000)
  check('branch switch select', branchSet, '')
  check('branch switch refetch', summaryReqs >= 3, 'summaryReqs=' + summaryReqs)
  text = await page.evaluate(() => document.body.innerText)
  check('branch dashboard renders', text.includes('لوحة التحكم'), '')

  // switch back to all branches
  await page.evaluate(() => {
    const sel = document.querySelector('select[aria-label="اختيار الفرع"]')
    if (!sel) return
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
    setter.call(sel, 'all')
    sel.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await sleep(1800)

  // ---- socket invalidation: expense:created + expense:deleted ----
  log('STEP socket invalidation')
  const baseReqs = summaryReqs
  const created = await page.evaluate(
    async (branchId) => {
      const tok = localStorage.getItem('gp_access_token')
      const r = await fetch('/api/branches/' + branchId + '/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
        body: JSON.stringify({ category: 'OTHER', amount: 12.5, note: 'smoke-m5' }),
      })
      return r.json()
    },
    bId,
  )
  const expenseId = created?.expense?.id
  check('expense created', Boolean(expenseId), 'expenseId=' + expenseId)
  await sleep(2500)
  check('expense:created invalidates dashboard', summaryReqs >= baseReqs + 1, 'summaryReqs=' + summaryReqs)

  const delRes = await page.evaluate(
    async ({ branchId, expId }) => {
      const tok = localStorage.getItem('gp_access_token')
      const r = await fetch('/api/branches/' + branchId + '/expenses/' + expId, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + tok },
      })
      return r.json()
    },
    { branchId: bId, expId: expenseId },
  )
  check('expense deleted', Boolean(delRes?.ok), '')
  await sleep(2500)
  check('expense:deleted invalidates dashboard', summaryReqs >= baseReqs + 2, 'summaryReqs=' + summaryReqs)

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
  'DELETE FROM pos_gold.expenses WHERE branch_id=' + cleanBranch + ' AND note="smoke-m5";',
)
sql('DELETE FROM pos_gold.silver_logs WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.silver_purchases WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.branch_bullions WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.branch_silver WHERE branch_id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.branches WHERE id=' + cleanBranch + ';')
sql('DELETE FROM pos_gold.users WHERE phone="' + ADMIN_PHONE + '";')

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)