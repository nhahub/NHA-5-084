import { prisma } from './prisma.js';

// متوسط سعر شراء جرام الفضة (رجالي + حريمي معاً) في فرع:
// مجموع (قيمة فواتير الموردين رجالي/حريمي + مشتريات إضافة الأرصدة رجالي/حريمي)
// ÷ مجموع الأوزان (بدون كسر وبدون سبائك)
export async function computeAvgSilverPrice(branchId: number): Promise<number> {
  const [invoiceAgg, purchaseAgg] = await Promise.all([
    prisma.supplierInvoiceItem.aggregate({
      where: {
        invoice: { branchId },
        systemType: { slug: { in: ['men', 'women'] } },
      },
      _sum: { price: true, weightGrams: true },
    }),
    prisma.silverPurchase.aggregate({
      where: { branchId, type: { in: ['MEN', 'WOMEN'] } },
      _sum: { price: true, weightGrams: true },
    }),
  ]);
  const sumPrice = (invoiceAgg._sum.price?.toNumber() ?? 0) + (purchaseAgg._sum.price?.toNumber() ?? 0);
  const sumWeight =
    (invoiceAgg._sum.weightGrams?.toNumber() ?? 0) + (purchaseAgg._sum.weightGrams?.toNumber() ?? 0);
  return sumWeight > 0 ? Math.round((sumPrice / sumWeight) * 100) / 100 : 0;
}