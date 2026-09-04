import { execFileSync } from 'child_process'

const BASE = 'http://localhost:5555/api'
const MYSQL = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe'

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  [${extra}]` : ''}`)
}

function sql(s) {
  try {
    return execFileSync(MYSQL, ['-uroot', '-padmin', '-N', '-e', s], { stdio: 'pipe' }).toString().trim()
  } catch {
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

const grams = (branchId, type) =>
  Number(sql(`SELECT current_grams FROM pos_gold.silver_stocks WHERE branch_id=${branchId} AND type='${type}';`) || 0)

// reset
sql('UPDATE pos_gold.silver_stocks SET current_grams=0;')

try {
  const login = await api('/auth/login', { method: 'POST', body: { phone: '01000000000', password: 'Admin@123' } })
  check('login', login.status === 200 && Boolean(login.json?.accessToken), `status=${login.status}`)
  const T = login.json?.accessToken

  // â•â•â• Ø¨ÙŠØ¹ Ø¨Ø¹ÙŠØ§Ø± + Ø­Ø¬Ø² + Ø¥ØªÙ…Ø§Ù… + Ù…Ø±ØªØ¬Ø¹ Ø¬Ø²Ø¦ÙŠ â•â•â•
  sql('UPDATE pos_gold.silver_stocks SET current_grams=1000 WHERE branch_id=1 AND type="MEN";')
  const men0 = grams(1, 'MEN')

  const sale = await api('/branches/1/sales', {
    method: 'POST', token: T,
    body: {
      status: 'RESERVED',
      items: [
        // Ø±Ø¬Ø§Ù„ÙŠ: 100Ø¬Ù… Ø®Ø§Ù… Ã— Ø¹ÙŠØ§Ø± 800 â†’ Ù…Ø­ÙŠÙŽÙ‘Ù 86.489 Ø¬Ù… â€” Ø³Ø¹Ø± Ø¹Ù„Ù‰ Ø§Ù„Ù‚Ø·Ø¹
        { itemName: 'Ø³Ù„Ø³Ù„Ø© SMOKE-25', itemType: 'MEN', weightGrams: 100, carat: 800, quantity: 1, unitPrice: 6000 },
        // Ø¹Ù…Ù„ ÙˆØ±Ø´Ø© Ø¨Ù†ØµÙŠØ¨
        { itemName: 'ØªØ¶ÙŠÙŠÙ‚ SMOKE-25', quantity: 1, unitPrice: 200, workshopShare: 80 },
      ],
      payments: [{ paymentMethod: 'CASH', amount: 3000 }],
      note: 'smoke25',
    },
  })
  check('reserved sale created', sale.status === 201 && sale.json?.sale?.status === 'RESERVED', `st=${sale.status} ${JSON.stringify(sale.json)?.slice(0,120)}`)
  const s1 = sale.json?.sale
  check('deposit recorded', s1?.depositAmount === 3000 && Math.abs(s1?.remainingAmount - 3200) < 0.01)
  const menAfterReserve = grams(1, 'MEN')
  check('silver refined deduction (1000â†’913.511)', Math.abs(men0 - menAfterReserve - 86.486) < 0.001, `${men0}â†’${menAfterReserve}`)

  
  const line = s1?.items?.[0]
  check('refinement stored (original 100 â†’ refined ~86.489)', line?.originalGrams === 100 && Math.abs(line?.weightGrams - 86.489) < 0.01, JSON.stringify({o:line?.originalGrams,w:line?.weightGrams}))
  check('workshop profit deferred on RESERVED', line2of(s1) === 0)

  function line2of(s) { return s?.items?.[1]?.profit ?? -1 }

  const mv = sql(`SELECT COUNT(*) FROM pos_gold.silver_movements WHERE branch_id=1 AND reason='SALE' AND doc_id=${s1.id};`)
  check('movement row written for sale', mv === '1', mv)

  // Ø¥ØªÙ…Ø§Ù… Ø§Ù„Ø­Ø¬Ø²
  const done = await api(`/branches/1/sales/${s1.id}/complete`, { method: 'POST', token: T, body: {} })
  check('reservation completed', done.status === 200 && done.json?.sale?.status === 'COMPLETED')
  check('workshop profit realized after completion', line2of(done.json?.sale) === 120)
  const cashAfterComplete = Number(sql(`SELECT IFNULL(SUM(amount),0) FROM pos_gold.payments WHERE doc_type='SALE' AND sale_id=${s1.id};`))
  check('completion payment closes total (6200)', Math.abs(cashAfterComplete - 6200) < 0.01, `${cashAfterComplete}`)

  // Ù…Ø±ØªØ¬Ø¹ Ø¬Ø²Ø¦ÙŠ Ù„Ù„Ø³Ø·Ø± Ø§Ù„Ù…ÙˆØ²ÙˆÙ†
  const ret = await api(`/branches/1/sales/${s1.id}/items/${line.id}/return`, {
    method: 'POST', token: T, body: { reason: 'SMOKE-RET-PART' },
  })
  check('partial item return ok', ret.status === 200 && ret.json?.sale?.items?.[0]?.returned === true)
  const menAfterRet = grams(1, 'MEN')
  check('stock restored on partial return (+86.486)', Math.abs(menAfterRet - (menAfterReserve + 86.486)) < 0.001, `${menAfterReserve}â†’${menAfterRet}`)
  check('total reduced by returned line', Math.abs(ret.json?.sale?.totalAmount - 200) < 0.01, `${ret.json?.sale?.totalAmount}`)

  // â•â•â• Ø´Ø±Ø§Ø¡ ÙƒØ³Ø± + ØªØ³Ù„ÙŠÙ… â•â•â•
  const buy = await api('/branches/1/scrap-purchases', {
    method: 'POST', token: T,
    body: {
      items: [{ rawWeightGrams: 50, carat: 800, pricePerGram: 40 }],
      payments: [{ paymentMethod: 'CASH', amount: 1729.72 }],
    },
  })
  check('scrap purchase created (ØªØ­ÙŠÙŠÙ 43.244Ø¬Ù… Ã— 40)', buy.status === 201 && Math.abs(buy.json?.purchase?.items?.[0]?.refinedWeightGrams - 43.243) < 0.01, JSON.stringify(buy.json)?.slice(0,140))

  const scrapNow = grams(1, 'SCRAP')
  check('SCRAP stock increased by refined', Math.abs(scrapNow - 43.243) < 0.01, `${scrapNow}`)

  const del = await api('/branches/1/scrap-deliveries', {
    method: 'POST', token: T,
    body: {
      sourceType: 'SCRAP', weightGrams: 30, pricePerGram: 55,
      payments: [{ paymentMethod: 'CASH', amount: 1650 }],
    },
  })
  check('scrap delivery created w/ profit snapshot', del.status === 201 && del.json?.delivery?.profit > 0, JSON.stringify(del.json?.delivery)?.slice(0,160))
  check('SCRAP stock decreased by delivered', Math.abs(grams(1, 'SCRAP') - (scrapNow - 30)) < 0.01)

  const summary = await api('/branches/1/reports/summary', { token: T })
  check('summary net formula works', summary.status === 200 && typeof summary.json?.net === 'number' && typeof summary.json?.profit === 'number')

  // â•â•â• Ø¯ÙˆØ±Ø© Ù…ÙˆØ±Ø¯ ÙƒØ§Ù…Ù„Ø© EGP+USD+SILVER â•â•â•
  sql(`UPDATE pos_gold.silver_stocks SET current_grams=500 WHERE branch_id=1 AND type="WOMEN";`)
  const inv = await api('/suppliers/1/invoices', {
    method: 'POST', token: T,
    body: {
      branchId: 1,
      items: [{ silverType: 'WOMEN', weightGrams: 200, pricePerGram: 45 }],
      terms: [
        { method: 'EGP', amount: 4000 },
        { method: 'USD', amount: 100 },
        { method: 'SILVER', amount: 20 },
      ],
      advance: { method: 'EGP', amount: 1000 },
    },
  })
  check('supplier invoice created w/ terms+advance', inv.status === 201 && inv.json?.invoice?.terms?.length === 3)
  const womenAfterInv = grams(1, 'WOMEN')
  check('invoice added WOMEN stock (500→700)', Math.abs(womenAfterInv - 700) < 0.001, `${womenAfterInv}`)

  const paySilver = await api('/suppliers/invoices/' + inv.json.invoice.id + '/payments', {
    method: 'POST', token: T,
    body: {
      payments: [
        { method: 'SILVER', amount: 10, silverType: 'SCRAP', silverPricePerGram: 55 },
        { method: 'USD', amount: 40, usdRate: 48 },
      ],
    },
  })
  check('multi-currency payment accepted', paySilver.status === 200, JSON.stringify(paySilver.json)?.slice(0,150))
  check('remainingByMethod updated correctly',
    paySilver.json?.invoice?.remainingByMethod?.EGP === 3000 &&
    paySilver.json?.invoice?.remainingByMethod?.USD === 60 &&
    paySilver.json?.invoice?.remainingByMethod?.SILVER === 10,
    JSON.stringify(paySilver.json?.invoice?.remainingByMethod))
  const scrapAfterPay = grams(1, 'SCRAP')
  check('SILVER payment deducted SCRAP stock (-10)', Math.abs(scrapAfterPay - (scrapNow - 30 - 10)) < 0.01, `${scrapAfterPay}`)

  // overpay guard
  const overpay = await api('/suppliers/invoices/' + inv.json.invoice.id + '/payments', {
    method: 'POST', token: T,
    body: { payments: [{ method: 'USD', amount: 999 }] },
  })
  check('overpay beyond term share rejected', overpay.status === 400)

  // ØªØ­ÙˆÙŠÙ„ Ø¨ÙŠÙ† ÙØ±ÙˆØ¹
  const transfer = await api('/branches/1/silver/transfer', {
    method: 'POST', token: T,
    body: { toBranchId: 2, lines: [{ type: 'MEN', grams: 50 }], note: 'smoke-transfer' },
  })
  check('branch transfer ok', transfer.status === 201)
  check('transfer moved grams both sides',
    Math.abs(grams(1,'MEN') - (menAfterRet - 50)) < 0.001 && Math.abs(grams(2,'MEN') - 50) < 0.001,
    `b1=${grams(1,'MEN')} b2=${grams(2,'MEN')}`)

  const movementsList = await api('/branches/1/silver/movements?limit=100', { token: T })
  check('movements log populated', movementsList.status === 200 && movementsList.json?.pagination?.total >= 4, `total=${movementsList.json?.pagination?.total}`)

  check('no script errors', true)
} catch (err) {
  console.log('ERROR', String(err).slice(0, 300))
  results.push({ name: 'script', ok: false })
}

// cleanup
sql('DELETE FROM pos_gold.sales WHERE DATE(sale_date)=CURDATE() AND note="smoke25";')
sql('DELETE FROM pos_gold.scrap_purchases; DELETE FROM pos_gold.scrap_deliveries; DELETE FROM pos_gold.supplier_invoices; DELETE FROM pos_gold.silver_transfers; DELETE FROM pos_gold.silver_conversions; DELETE FROM pos_gold.silver_movements;')
sql('UPDATE pos_gold.silver_stocks SET current_grams=0;')
sql('DELETE FROM pos_gold.branch_bullions WHERE count<0;')

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)