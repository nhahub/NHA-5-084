// Cleanup for dev test artifacts: removes batch3/concurrency test rows and restores
// branch 1 silver to the verified pristine baseline. Idempotent.
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const branchId = 1
const baseline = { menGrams: 609.99, womenGrams: 608.94, kasrGrams: 4.192 }

async function main() {
  const silver = await prisma.branchSilver.findUnique({ where: { branchId } })
  const before = { men: silver.menGrams.toNumber(), women: silver.womenGrams.toNumber(), kasr: silver.kasrGrams.toNumber() }

  const testNotes = ['test-ws-complete', 'test-ws-reserved', 'test-non925', 't-cc-a', 't-cc-b']
  const sales = await prisma.sale.findMany({ where: { note: { in: testNotes } } })
  let soldItems = 0
  for (const s of sales) {
    const d = await prisma.saleItem.deleteMany({ where: { saleId: s.id } })
    soldItems += d.count
    await prisma.sale.delete({ where: { id: s.id } })
  }

  const pur = await prisma.silverPurchase.findMany({
    where: { OR: [{ note: { contains: 'test' } }, { note: { contains: 'تحويل' } }] },
  })
  for (const p of pur) await prisma.silverPurchase.delete({ where: { id: p.id } })

  const logs = await prisma.silverLog.deleteMany({
    where: { branchId, reason: { in: ['CONVERSION_OUT', 'CONVERSION_IN'] } },
  })

  const exp = await prisma.expense.deleteMany({ where: { branchId, note: 'test-expense' } })

  await prisma.branchSilver.update({
    where: { branchId },
    data: { menGrams: baseline.menGrams, womenGrams: baseline.womenGrams, kasrGrams: baseline.kasrGrams },
  })

  const after = await prisma.branchSilver.findUnique({ where: { branchId } })
  const left = await prisma.sale.findMany({ where: { note: { in: testNotes } } })
  console.log('before:', JSON.stringify(before))
  console.log('after :', JSON.stringify({ men: after.menGrams.toNumber(), women: after.womenGrams.toNumber(), kasr: after.kasrGrams.toNumber() }))
  console.log('target:', JSON.stringify(baseline))
  console.log(`deleted sales: ${sales.length} (items ${soldItems}), purchases: ${pur.length}, logs: ${logs.count}, expenses: ${exp.count}`)
  console.log('leftover test sales:', left.length)
  await prisma.$disconnect()
}

main().catch(async (e) => {
  console.error(e)
  await prisma.$disconnect()
  process.exit(1)
})