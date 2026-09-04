import puppeteer from 'puppeteer-core'
import bcrypt from 'bcryptjs'
import { execFileSync } from 'child_process'

const BASE = 'http://localhost:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const ADMIN_PHONE = '01119998877'
const ADMIN_PASS = 'SmokePass99!'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })

const consoleErrors = []
const pageErrors = []
const http404 = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text())
})
page.on('pageerror', (e) => pageErrors.push(String(e)))
page.on('response', (res) => {
  if (res.status() === 404) http404.push(res.url())
})

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok: Boolean(ok), extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  [${extra}]` : ''}`)
}

try {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2', timeout: 30000 })
  check('login page loads', await page.$('input') !== null)

  await page.type('#phone', ADMIN_PHONE, { delay: 10 })
  await sleep(200)
  await page.type('#password', ADMIN_PASS, { delay: 10 })
  await sleep(200)
  const submitBtn = await page.$('form button[type="submit"]')
  if (submitBtn) {
    await submitBtn.click()
  } else {
    await page.keyboard.press('Enter')
  }
  await sleep(2500)

  const loggedIn = page.url().includes('/login') === false
  check('login succeeds', loggedIn, page.url())

  await page.goto(`${BASE}/branches/1/sales`, { waitUntil: 'networkidle2', timeout: 30000 })
  await sleep(2500)

  const bodyText = await page.evaluate(() => document.body.innerText)
  check('POS main renders', bodyText.includes('تسجيل البيعة'), '')
  check('POS tabs render', /شراء كسر/.test(bodyText), '')
  check('silver avg-cost block renders', bodyText.includes('متوسط سعر الجرام'), '')

  const tabButtons = await page.$$('button')
  let historyBtn = null
  for (const b of tabButtons) {
    const t = await page.evaluate((el) => el.textContent, b)
    if (t && t.includes('السجل')) { historyBtn = b; break }
  }
  if (historyBtn) {
    await historyBtn.click()
    await sleep(2500)
    const hText = await page.evaluate(() => document.body.innerText)
    check('history/ReportPanel renders', hText.includes('البيعة') && hText.includes('المصروفات'), '')
    check('report panel day-period renders', hText.includes('التقرير اليومي'), '')

    const filterBtn = await page.$('button[aria-expanded]')
    if (filterBtn) {
      await filterBtn.click()
      await sleep(400)
      const chips = await page.$$('button')
      for (const c of chips) {
        const t = await page.evaluate((el) => el.textContent, c)
        if (t && t.trim() === 'كل الفترات') {
          await c.click()
          break
        }
      }
      await sleep(2500)
      const allText = await page.evaluate(() => document.body.innerText)
      check('sales list renders with all-period filter', /فاتورة/.test(allText), '')
    } else {
      check('date filter button found', false, 'no date filter')
    }
  } else {
    check('history/ReportPanel tab found', false, 'no tab matched')
  }

  const session = await page.evaluate(() => {
    const html = document.documentElement.outerHTML
    return html.length
  })
  check('DOM alive after interactions', session > 5000, '')

  check('no page JS errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 200))
  const realConsoleErrors = consoleErrors.filter((e) => !/favicon|Failed to load resource/.test(e))
  check('no console errors', realConsoleErrors.length === 0, realConsoleErrors.join(' | ').slice(0, 300))
  const real404 = http404.filter((u) => !u.includes('favicon'))
  check('no 404 resources', real404.length === 0, real404.join(' | ').slice(0, 400))
} catch (err) {
  console.log('ERROR', String(err))
  results.push({ name: 'script', ok: false, extra: String(err) })
} finally {
  await browser.close()
  sql('DELETE FROM pos_gold.users WHERE phone="' + ADMIN_PHONE + '";')
}

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)