import puppeteer from 'puppeteer-core'
import bcrypt from 'bcryptjs'
import { execFileSync } from 'child_process'

const BASE = 'http://localhost:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const ADMIN_PHONE = '01129998877'
const ADMIN_PASS = 'SmokeAdmin99!'
const TEST_USER = { name: 'سمك رن', phone: '01137776655', pass: 'TestUser99!' }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

function sql(statement) {
  try {
    execFileSync(MYSQL, ['-uroot', '-padmin', '-e', statement], { stdio: 'pipe' })
  } catch (e) {
    // ignore warnings / non-fatal
  }
}

// ---- seed temp admin ----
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

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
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
  // ---- login ----
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2', timeout: 30000 })
  check('login page loads', await page.$('#phone') !== null)
  await page.type('#phone', ADMIN_PHONE, { delay: 5 })
  await page.type('#password', ADMIN_PASS, { delay: 5 })
  await page.click('form button[type="submit"]')
  await sleep(2500)
  check('login succeeds', !page.url().includes('/login'), page.url())

  // ---- users page ----
  await page.goto(`${BASE}/users`, { waitUntil: 'networkidle2', timeout: 30000 })
  await sleep(2000)
  let text = await page.evaluate(() => document.body.innerText)
  check('users page renders', text.includes('المستخدمين'), '')
  check('users list renders (SmokeAdmin visible)', text.includes('SmokeAdmin'), '')

  // ---- create user ----
  await clickButtonWithText('إضافة مستخدم')
  await page.waitForSelector('#u-name', { timeout: 5000 }).catch(() => {})
  check('create dialog opens', (await page.$('#u-name')) !== null)
  await page.type('#u-name', TEST_USER.name, { delay: 5 })
  await page.type('#u-phone', TEST_USER.phone, { delay: 5 })
  await page.type('#u-password', TEST_USER.pass, { delay: 5 })
  // select first branch checkbox
  const checkboxes = await page.$$('input[type="checkbox"]')
  if (checkboxes.length > 0) {
    await checkboxes[0].click()
  }
  await sleep(200)
  await page.click('form button[type="submit"]')
  await sleep(2500)
  text = await page.evaluate(() => document.body.innerText)
  check('create user appears in list', text.includes(TEST_USER.name), '')

// ---- edit user ----
  const cards = await page.$$('[data-slot="card"]')
  let targetCard = null
  for (const c of cards) {
    const t = await page.evaluate((el) => el.textContent, c)
    if (t && t.includes(TEST_USER.name)) {
      targetCard = c
      break
    }
  }
  if (targetCard) {
    const cardBtns = await targetCard.$$('button')
    if (cardBtns.length >= 2) {
      await cardBtns[0].click()
      await sleep(500)
      const nameInput = await page.$('#u-name')
      await nameInput.click()
      await page.keyboard.down('Control')
      await page.keyboard.press('KeyA')
      await page.keyboard.up('Control')
      await page.type('#u-name', 'سمك رن معدل', { delay: 5 })
      await page.click('form button[type="submit"]')
      await sleep(2500)
      text = await page.evaluate(() => document.body.innerText)
      check('edit user reflects name', text.includes('سمك رن معدل'), '')
    } else {
      check('edit button found', false, 'no card buttons')
    }
  } else {
    check('created user card found', false, 'card not located')
  }

  // ---- delete user ----
  const cards2 = await page.$$('[data-slot="card"]')
  let deletedViaUi = false
  for (const c of cards2) {
    const t = await page.evaluate((el) => el.textContent, c)
    if (t && t.includes('سمك رن معدل')) {
      const cardBtns = await c.$$('button')
      if (cardBtns.length >= 2) {
        await cardBtns[1].click()
        await sleep(500)
        const btns = await page.$$('button')
        let confirmed = false
        for (const b of btns) {
          const bt = await page.evaluate((el) => el.textContent, b)
          if (bt && bt.trim() === 'حذف') {
            await b.click()
            confirmed = true
            break
          }
        }
        console.log('DEBUG confirmBtnFound=', confirmed)
        await sleep(2500)
        const dbg = await page.evaluate(() => document.body.innerText)
        console.log('DEBUG hasDeletedToast=', dbg.includes('تم حذف المستخدم'))
        deletedViaUi = confirmed
        break
      }
    }
  }
  text = await page.evaluate(() => document.body.innerText)
  check('delete user removes from list', !text.includes('سمك رن معدل'), '')
  check('delete confirmed via UI', deletedViaUi, '')

  // ---- logout ----
  const logoutClicked = await clickButtonWithText('تسجيل الخروج')
  check('logout button found', logoutClicked, '')
  if (logoutClicked) {
    await sleep(2000)
    check('logout redirects to login', page.url().includes('/login'), page.url())
  }

check('no page JS errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 200))
  const realConsoleErrors = consoleErrors.filter(
    (e) => !/favicon|Failed to load resource|cannot be given refs/.test(e),
  )
  check('no console errors', realConsoleErrors.length === 0, realConsoleErrors.join(' | ').slice(0, 300))
} catch (err) {
  console.log('ERROR', String(err))
  results.push({ name: 'script', ok: false, extra: String(err) })
} finally {
  await browser.close()
}

// ---- cleanup ----
sql('DELETE FROM pos_gold.users WHERE phone="' + ADMIN_PHONE + '" OR phone="' + TEST_USER.phone + '";')

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
