import { execFileSync } from 'child_process'

const BASE = 'http://localhost:5555/api'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  [${extra}]` : ''}`)
}

function sql(statement) {
  try {
    return execFileSync(MYSQL, ['-uroot', '-padmin', '-N', '-e', statement], { stdio: 'pipe' }).toString().trim()
  } catch (e) {
    return ''
  }
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  let json = null
  try { json = await res.json() } catch {}
  return { status: res.status, json }
}

// ---------- reset stocks & cleanup leftovers from prior runs ----------
sql('UPDATE pos_gold.silver_stocks SET current_grams=0 WHERE branch_id=1;')
sql('DELETE FROM pos_gold.sales WHERE note IS NULL AND total_amount IN (5000) AND branch_id=1;')

let failures = 0

try {
  // ---------- auth ----------
  const login = await api('/auth/login', { method: 'POST', body: { phone: '01000000000', password: 'Admin@123' } })
  check('login', login.status === 200 && Boolean(login.json?.accessToken), `status=${login.status}`)
  const T = login.json?.accessToken
  if (!T) throw new Error('no token')

  // ---------- health ----------
  const health = await api('/health')
  check('health', health.status === 200 && health.json?.status === 'ok')

  // ---------- branches ----------
  const branches = await api('/branches', { token: T })
  check('branches list = 5', branches.status === 200 && branches.json?.items?.length === 5, `got ${branches.json?.items?.length}`)

  // ---------- catalog ----------
  const cats = await api('/catalog/categories?branchId=1', { token: T })
  check('catalog categories', cats.status === 200 && Array.isArray(cats.json?.items) && cats.json.items.length > 0)

  // ---------- suppliers CRUD ----------
  const supCreate = await api('/suppliers', {
    method: 'POST', token: T,
    body: { name: 'SMOKE-SUP', phone: '01555777999', address: 'smoke', branchId: 1 },
  })
  check('supplier create', supCreate.status === 201, `status=${supCreate.status}`)
  const supId = supCreate.json?.supplier?.id

  const supPatch = await api(`/suppliers/${supId}`, { method: 'PATCH', token: T, body: { name: 'SMOKE-SUP-2' } })
  check('supplier update', supPatch.status === 200 && supPatch.json?.supplier?.name === 'SMOKE-SUP-2')

  // duplicate phone rejected
  const supDup = await api('/suppliers', {
    method: 'POST', token: T,
    body: { name: 'SMOKE-DUP', phone: '01555777999', branchId: 1 },
  })
  check('supplier duplicate phone rejected', supDup.status === 409)

  const supDelete = await api(`/suppliers/${supId}`, { method: 'DELETE', token: T })
  check('supplier hard delete', supDelete.status === 200)
  const gone = sql(`SELECT COUNT(*) FROM pos_gold.suppliers WHERE id=${supId};`)
  check('supplier row really deleted in DB', gone === '0')

  // ---------- expenses CRUD ----------
  const expCreate = await api('/branches/1/expenses', { method: 'POST', token: T, body: { type: 'OTHER', amount: 25.5, note: 'smoke' } })
  check('expense create', expCreate.status === 201 && expCreate.json?.expense?.amount === 25.5)
  const expId = expCreate.json?.expense?.id

  const expList = await api('/branches/1/expenses?type=OTHER', { token: T })
  check('expense list filter by type', expList.status === 200 && expList.json?.items?.some((e) => e.id === expId))

  const expDelete = await api(`/branches/1/expenses/${expId}`, { method: 'DELETE', token: T })
  check('expense hard delete', expDelete.status === 200)

  // ---------- silver stock top-up via SQL (admin adjustment path) ----------
  sql('UPDATE pos_gold.silver_stocks SET current_grams=500 WHERE branch_id=1 AND type="MEN";')

  // ---------- sales: workshop-only sale (no weight) ----------
  const ws = await api('/branches/1/sales', {
    method: 'POST', token: T,
    body: {
      items: [{ categoryId: 10, itemName: 'تضييق دبلة SMOKE', quantity: 1, unitPrice: 100 }],
      payments: [{ paymentMethod: 'CASH', amount: 100 }],
    },
  })
  check('workshop sale created APPROVED', ws.status === 201 && ws.json?.sale?.status === 'APPROVED')

  // payments must equal total → reject mismatch
  const badPay = await api('/branches/1/sales', {
    method: 'POST', token: T,
    body: {
      items: [{ itemName: 'خاتم SMOKE', quantity: 1, unitPrice: 50 }],
      payments: [{ paymentMethod: 'CASH', amount: 40 }],
    },
  })
  check('payment sum != total rejected', badPay.status === 400)

  // weighted MEN sale: 100g @ 50 EGP/g qty1 = 5000
  const wSale = await api('/branches/1/sales', {
    method: 'POST', token: T,
    body: {
      items: [{ itemName: 'سلسلة رجالي SMOKE', itemType: 'MEN', weightGrams: 100, quantity: 1, unitPrice: 5000 }],
      payments: [
        { paymentMethod: 'CASH', amount: 3000 },
        { paymentMethod: 'WALLET', amount: 2000 },
      ],
    },
  })
  check('weighted split-payment sale created', wSale.status === 201 && wSale.json?.sale?.totalAmount === 5000, `status=${wSale.status}`)
  const saleId = wSale.json?.sale?.id
  const payMethods = (wSale.json?.sale?.payments ?? []).map((p) => p.paymentMethod).sort().join(',')
  check('split payments stored (CASH+WALLET)', payMethods === 'CASH,WALLET', payMethods)

  // stock deducted: 500 - 100 = 400
  let menAfter = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="MEN";') || 0)
  check('silver stock deducted to 400g', Math.abs(menAfter - 400) < 0.0001, `got ${menAfter}`)

  // overselling guarded: try 600g when only 400 available
  const oversell = await api('/branches/1/sales', {
    method: 'POST', token: T,
    body: {
      items: [{ itemName: 'OVER', itemType: 'MEN', weightGrams: 600, quantity: 1, unitPrice: 100 }],
      payments: [{ paymentMethod: 'CASH', amount: 100 }],
    },
  })
  check('oversell guarded (insufficient stock)', oversell.status === 400)

  // detailed report shows low-stock flag false (400 >= min? min=1000 → low true)
  const report = await api('/branches/1/reports/detailed', { token: T })
  const menRow = (report.json?.silverStocks ?? []).find((s) => s.type === 'MEN')
  check('report exposes silverStocks + low flag', report.status === 200 && menRow?.currentGrams === 400 && menRow?.low === true, JSON.stringify(menRow))

  // ---------- return restores grams ----------
  const ret = await api(`/branches/1/sales/${saleId}/return`, { method: 'POST', token: T, body: { reason: 'SMOKE-RET' } })
  check('sale return created', ret.status === 201)
  menAfter = Number(sql('SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=1 AND type="MEN";') || 0)
  check('return restored stock to 500g', Math.abs(menAfter - 500) < 0.0001, `got ${menAfter}`)

  // double return rejected
  const ret2 = await api(`/branches/1/sales/${saleId}/return`, { method: 'POST', token: T, body: {} })
  check('double return rejected', ret2.status === 400)

  // returns list
  const returnsList = await api('/branches/1/returns', { token: T })
  check('returns list contains our return', returnsList.status === 200 && returnsList.json?.items?.some((r) => r.saleId === saleId || r.sale?.id === saleId))

  // ---------- reports summary + dashboard ----------
  const summary = await api('/branches/1/reports/summary', { token: T })
  check('reports summary', summary.status === 200 && typeof summary.json?.net === 'number')

  const dash = await api('/dashboard/summary', { token: T })
  check('dashboard summary kpis', dash.status === 200 && typeof dash.json?.kpis?.sales === 'number')

  const trend = await api('/dashboard/trend?granularity=month', { token: T })
  check('dashboard trend points', trend.status === 200 && Array.isArray(trend.json?.points))

  // ---------- users guard: cashier cannot access admin endpoints ----------
  const cashierLogin = await api('/auth/login', { method: 'POST', body: { phone: '0110000002', password: 'Cashier@123' } })
  check('cashier login', cashierLogin.status === 200)
  const usersAsCashier = await api('/users', { token: cashierLogin.json?.accessToken })
  check('cashier blocked from /users (403)', usersAsCashier.status === 403, `status=${usersAsCashier.status}`)
} catch (err) {
  console.log('ERROR', String(err))
  results.push({ name: 'script', ok: false })
}

// ---------- cleanup ----------
sql('DELETE FROM pos_gold.sales WHERE id > 0 AND branch_id=1 AND DATE(sale_date)=CURDATE();')
sql('UPDATE pos_gold.silver_stocks SET current_grams=0;')
sql('DELETE FROM pos_gold.expenses WHERE note="smoke";')
sql('DELETE FROM pos_gold.suppliers WHERE name LIKE "SMOKE%";')

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)