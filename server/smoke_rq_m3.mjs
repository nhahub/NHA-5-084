import puppeteer from 'puppeteer-core'
import bcrypt from 'bcryptjs'
import { execFileSync } from 'child_process'
import { appendFileSync } from 'node:fs'

const BASE = 'http://localhost:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const ADMIN_PHONE = '01129998877'
const ADMIN_PASS = 'SmokeAdmin99!'
const BRANCH_A = 'SMOKE-BRANCH-A'
const BRANCH_B = 'SMOKE-BRANCH-B'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function log(msg) {
  console.log(msg)
  appendFileSync('smoke_m3.log', `${new Date().toISOString()} ${msg}\n`)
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

async function findCard(text) {
  const cards = await page.$$('[data-slot="card"]')
  for (const c of cards) {
    const t = await page.evaluate((el) => el.textContent, c)
    if (t && t.includes(text)) return c
  }
  return null
}

async function pickOption(card, buttonIndex, optionText) {
  const btns = await card.$$('button')
  if (!btns[buttonIndex]) return false
  await btns[buttonIndex].click()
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

async function inputValue(selector) {
  try {
    return await page.$eval(selector, (el) => el.value)
  } catch {
    return null
  }
}

async function waitForValue(selector, expected, timeout = 6000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const v = await inputValue(selector)
    if (v !== null && v.replace(/\.0+$/, '') === String(expected)) return true
    await sleep(300)
  }
  return false
}

// evaluate-based input set that works even with a second tab open
async function setInputViaJS(selector, text) {
  await page.$eval(
    selector,
    (el, val) => {
      const proto =
        el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    text,
  )
}

async function domClickFirstSubmit() {
  await page.evaluate(() => {
    const btn = document.querySelector('form button[type="submit"]')
    if (btn) btn.click()
  })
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

// ---- seed temp admin + temp branches ----
const hash = await bcrypt.hash(ADMIN_PASS, 10)
sql(
  'INSERT INTO pos_gold.users (phone, password_hash, name, role, is_active, updated_at) VALUES ("' +
    ADMIN_PHONE + '", "' + hash + '", "SmokeAdmin", "ADMIN", 1, NOW());',
)
const aId = Number(
  mysqlRaw(
    'INSERT INTO pos_gold.branches (name, updated_at) VALUES ("' + BRANCH_A + '", NOW()); SELECT LAST_INSERT_ID();',
  ).split('\n').filter(Boolean).pop(),
)
const bId = Number(
  mysqlRaw(
    'INSERT INTO pos_gold.branches (name, updated_at) VALUES ("' + BRANCH_B + '", NOW()); SELECT LAST_INSERT_ID();',
  ).split('\n').filter(Boolean).pop(),
)
console.log('temp branches:', aId, bId)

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
  log('STEP login')
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  check('login page loads', (await page.$('#phone')) !== null)
  await page.type('#phone', ADMIN_PHONE, { delay: 5 })
  await page.type('#password', ADMIN_PASS, { delay: 5 })
  await page.click('form button[type="submit"]')
  await sleep(2500)
  check('login succeeds', !page.url().includes('/login'), page.url())

  log('STEP render')
  await page.goto(`${BASE}/branches/${aId}/silver`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(2000)
  let text = await page.evaluate(() => document.body.innerText)
  check('silver page renders', text.includes('أرصدة الفضة') && text.includes(BRANCH_A), '')
  check('balance inputs present', (await page.$('#menGrams')) !== null && (await page.$('#kasrGrams')) !== null, '')
  check('admin sections render', text.includes('إضافة وزن الفضة') && text.includes('تحويل كسر') && text.includes('تحويل فضة لفرع آخر'), '')
  check('bullion card renders', text.includes('رصيد السبائك'), '')
  check('log empty state', text.includes('لا توجد حركات مسجلة بعد'), '')

  log('STEP bullion')
  const bullionForm = await page.evaluateHandle((m) => {
    const forms = document.querySelectorAll('form')
    for (const f of forms) if (f.textContent.includes('إضافة سبائك للمخزون')) return f
    return null
  })
  if (bullionForm && (await bullionForm.asElement())) {
    const form = bullionForm.asElement()
    const inputs = await form.$$('input')
    await inputs[0].type('SMOKE-X', { delay: 5 })
    await inputs[1].type('100', { delay: 5 })
    await inputs[2].type('2', { delay: 5 })
    const btns = await form.$$('button')
    await btns[btns.length - 1].click()
    await sleep(2500)
    text = await page.evaluate(() => document.body.innerText)
    check('bullion add toast', text.includes('تمت إضافة السبائك للمخزون'), '')
    check('bullion appears in stock', text.includes('SMOKE-X'), '')
  } else {
    check('bullion form found', false, 'form not located')
  }

  log('STEP MEN purchase')
  const purchaseCard = await findCard('إضافة وزن الفضة بسعر الجرام')
  if (purchaseCard) {
    await page.type('#purchase-weight', '10', { delay: 5 })
    await page.type('#purchase-price', '2500', { delay: 5 })
    const btns = await purchaseCard.$$('button')
    await btns[btns.length - 1].click()
    await sleep(2500)
    text = await page.evaluate(() => document.body.innerText)
    check('purchase toast', text.includes('تم إضافة وزن الفضة وتسجيل سعر الجرام'), '')
    check('men balance updates to 10', await waitForValue('#menGrams', 10), `val=${await inputValue('#menGrams')}`)
  } else {
    check('purchase card found', false, '')
  }

  log('STEP KASR purchase')
  if (purchaseCard) {
    const okPick = await pickOption(purchaseCard, 0, 'كسر')
    check('purchase type picker selects KASR', okPick, '')
    await page.type('#purchase-weight', '8', { delay: 5 })
    await page.type('#purchase-price', '1800', { delay: 5 })
    const btns = await purchaseCard.$$('button')
    await btns[btns.length - 1].click()
    await sleep(2500)
    check('kasr balance updates to 8', await waitForValue('#kasrGrams', 8), `val=${await inputValue('#kasrGrams')}`)
  }

  log('STEP convert')
  const convertCard = await findCard('تحويل كسر إلى حريمي')
  if (convertCard) {
    await page.type('#conv-weight', '5', { delay: 5 })
    await page.type('#conv-kasr-ppg', '1800', { delay: 5 })
    await page.type('#conv-target-ppg', '2600', { delay: 5 })
    const btns = await convertCard.$$('button')
    await btns[btns.length - 1].click()
    await sleep(2500)
    text = await page.evaluate(() => document.body.innerText)
    check('convert toast', text.includes('تم تحويل الكسر وتسجيل سعر الجرام للمتوسط'), '')
    check('kasr after convert = 3', await waitForValue('#kasrGrams', 3), `val=${await inputValue('#kasrGrams')}`)
  } else {
    check('convert card found', false, '')
  }

  log('STEP socket')
  const page2 = await browser.newPage()
  await page2.setViewport({ width: 1440, height: 900 })
  await page2.goto(`${BASE}/branches/${aId}/silver`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(2500)
  check('second tab renders', (await page2.$('#menGrams')) !== null, '')

  // save balances (men -> 12) on page 1 (evaluate-based to avoid puppeteer click actionability hang with 2 tabs)
  await setInputViaJS('#menGrams', '12')
  await domClickFirstSubmit()
  await sleep(2000)
  check('save balances toast', (await page.evaluate(() => document.body.innerText)).includes('تم حفظ أرصدة الفضة'), '')
  check('men balance after save = 12', await waitForValue('#menGrams', 12), `val=${await inputValue('#menGrams')}`)

  await sleep(2000)
  let p2flash = false
  try {
    const p2t = await page2.evaluate(() => document.body.innerText)
    p2flash = p2t.includes('تم تحديث الفضة بواسطة مستخدم آخر')
  } catch (e2) {
    log('page2 evaluate err: ' + e2)
  }
  check('second tab sees live update flash', p2flash, '')
  let p2val = null
  try {
    p2val = await page2.$eval('#menGrams', (el) => el.value).catch(() => null)
  } catch (e2) {
    log('page2 $eval err: ' + e2)
  }
  check('second tab value syncs to 12', p2val === '12', `val=${p2val}`)

  await page2.close()
  await sleep(800)

  log('STEP transfer')
  const transferCard = await findCard('تحويل فضة لفرع آخر')
  if (transferCard) {
    const okDest = await pickOption(transferCard, 0, BRANCH_B)
    check('transfer destination picker', okDest, '')
    const tInputs = await transferCard.$$('input')
    await tInputs[0].type('3', { delay: 5 })
    const tBtns = await transferCard.$$('button')
    await tBtns[tBtns.length - 1].click()
    await sleep(2500)
    text = await page.evaluate(() => document.body.innerText)
    check('transfer toast', text.includes('تم تحويل الفضة للفرع الآخر'), '')
  } else {
    check('transfer card found', false, '')
  }

  log('STEP destination')
  await page.goto(`${BASE}/branches/${bId}/silver`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(2000)
  check('destination branch shows men = 3', await waitForValue('#menGrams', 3), `val=${await inputValue('#menGrams')}`)
  text = await page.evaluate(() => document.body.innerText)
  check('destination branch renders', text.includes(BRANCH_B), '')

  log('STEP log entries')
  await page.goto(`${BASE}/branches/${aId}/silver`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(2000)
  text = await page.evaluate(() => document.body.innerText)
  check('log now has entries', !text.includes('لا توجد حركات مسجلة بعد'), '')

  check('no page JS errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 200))
  const realConsoleErrors = consoleErrors.filter((e) => !/favicon|Failed to load resource|cannot be given refs/.test(e))
  check('no console errors', realConsoleErrors.length === 0, realConsoleErrors.join(' | ').slice(0, 300))
} catch (err) {
  console.log('ERROR', String(err))
  results.push({ name: 'script', ok: false, extra: String(err) })
} finally {
  await browser.close()
}

// ---- cleanup ----
sql(
  'DELETE FROM pos_gold.silver_logs WHERE branch_id IN (' + aId + ',' + bId + ');' +
    'DELETE FROM pos_gold.silver_purchases WHERE branch_id IN (' + aId + ',' + bId + ');' +
    'DELETE FROM pos_gold.branch_bullions WHERE branch_id IN (' + aId + ',' + bId + ');' +
    'DELETE FROM pos_gold.branch_silver WHERE branch_id IN (' + aId + ',' + bId + ');' +
    'DELETE FROM pos_gold.branches WHERE id IN (' + aId + ',' + bId + ');' +
    'DELETE FROM pos_gold.users WHERE phone="' + ADMIN_PHONE + '";',
)

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)