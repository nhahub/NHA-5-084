import { PrismaClient, Role, SilverType } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const branchesData = [
  { name: 'مول الهانوفيل', address: 'حي النسيم، الرياض', phone: '0112223344' },
  { name: 'مول العجمي', address: 'العجمي، الإسكندرية', phone: '033445566' },
  { name: 'العاشر', address: 'العاشر من رمضان', phone: '015112233' },
  { name: 'فرع الهايبر', address: 'هايبر وان، الشيخ زايد', phone: '022223344' },
  { name: 'وسط البلد', address: 'وسط البلد، القاهرة', phone: '022334455' },
];

const SILVER_TYPES = [SilverType.MEN, SilverType.WOMEN, SilverType.SCRAP, SilverType.BULLION];
const MIN_STOCK: Record<SilverType, number> = {
  [SilverType.MEN]: 1000,
  [SilverType.WOMEN]: 1000,
  [SilverType.SCRAP]: 500,
  [SilverType.BULLION]: 200,
};

// الأنواع — عامة لكل الفروع
const itemTypesData = [
  { name: 'رجالي', slug: 'men' },
  { name: 'حريمي', slug: 'women' },
  { name: 'أعمال ورشة', slug: 'workshop' },
];

// الأصناف لكل نوع
const categoriesBySlug: Record<string, Array<{ name: string; soldByWeight: boolean }>> = {
  men: [
    { name: 'سلاسل', soldByWeight: true },
    { name: 'خواتم', soldByWeight: true },
    { name: 'دبل', soldByWeight: true },
    { name: 'اساور', soldByWeight: true },
    { name: 'انسيالات', soldByWeight: true },
    { name: 'دلايات', soldByWeight: true },
  ],
  women: [
    { name: 'سلاسل', soldByWeight: true },
    { name: 'خواتم', soldByWeight: true },
    { name: 'دبل', soldByWeight: true },
    { name: 'اساور', soldByWeight: true },
    { name: 'انسيالات', soldByWeight: true },
    { name: 'دلايات', soldByWeight: true },
    { name: 'حلقان', soldByWeight: true },
    { name: 'توينز', soldByWeight: false },   // بالقطعة
    { name: 'بيرسنج', soldByWeight: false },  // بالقطعة
    { name: 'خلخال', soldByWeight: true },
  ],
  workshop: [
    { name: 'تضييق / توسيع', soldByWeight: false },
    { name: 'حفر ليزر', soldByWeight: false },
    { name: 'لحام', soldByWeight: false },
    { name: 'تركيب فص', soldByWeight: false },
    { name: 'شغل عمولة', soldByWeight: false },
  ],
};

const bullionsData = [
  { name: 'مصنع الصفا', weightPerBullion: 50, count: 10 },
  { name: 'دار الفضة', weightPerBullion: 31.1, count: 20 },
];

const adminPhone = process.env.ADMIN_PHONE ?? '01294987710';
const adminPassword = process.env.ADMIN_INITIAL_PASSWORD ?? 'Admin@123';
const isProduction = process.env.NODE_ENV === 'production';

async function main() {
  console.log('🌱 Seeding database...');

  // Branches
  const branchMap: Record<string, number> = {};
  for (const b of branchesData) {
    const created = await prisma.branch.upsert({
      where: { name: b.name },
      update: b,
      create: b,
    });
    branchMap[b.name] = created.id;
  }
  console.log(`  branches: ${branchesData.length}`);

  // Silver stocks ×4 types per branch
  for (const branchId of Object.values(branchMap)) {
    await prisma.silverStock.createMany({
      data: SILVER_TYPES.map((type) => ({
        branchId, type, currentGrams: 0, minStockGrams: MIN_STOCK[type],
      })),
      skipDuplicates: true,
    });
  }
  console.log(`  silver stocks: ${SILVER_TYPES.length} types × ${Object.keys(branchMap).length} branches`);

  // Bullions @ main branch
  const mainBranchId = branchMap['مول الهانوفيل'];
  for (const bl of bullionsData) {
    const bt = await prisma.bullionType.upsert({
      where: { name: bl.name },
      update: {},
      create: { name: bl.name },
    });
    await prisma.branchBullion.upsert({
      where: { branchId_bullionTypeId_weightPerBullion: { branchId: mainBranchId, bullionTypeId: bt.id, weightPerBullion: bl.weightPerBullion } },
      update: { count: bl.count },
      create: { branchId: mainBranchId, bullionTypeId: bt.id, weightPerBullion: bl.weightPerBullion, count: bl.count },
    });
  }
  console.log(`  bullions: ${bullionsData.length}`);

  // Item types (global)
  const typeMap: Record<string, number> = {};
  for (const t of itemTypesData) {
    const created = await prisma.itemType.upsert({
      where: { slug: t.slug },
      update: { name: t.name },
      create: t,
    });
    typeMap[t.slug] = created.id;
  }
  console.log(`  item types: ${itemTypesData.length}`);

  // Categories per type (global)
  let catCount = 0;
  for (const [slug, cats] of Object.entries(categoriesBySlug)) {
    for (const c of cats) {
      await prisma.category.upsert({
        where: { typeId_name: { typeId: typeMap[slug], name: c.name } },
        update: { soldByWeight: c.soldByWeight },
        create: { name: c.name, typeId: typeMap[slug], soldByWeight: c.soldByWeight },
      });
      catCount++;
    }
  }
  console.log(`  categories: ${catCount}`);

  // Suppliers
  for (const s of suppliersSeed) {
    await prisma.supplier.upsert({
      where: { phone: s.phone },
      update: { name: s.name, address: s.address, branchId: mainBranchId },
      create: { ...s, branchId: mainBranchId },
    });
  }
  console.log(`  suppliers: ${suppliersSeed.length}`);

  // Admin user — لا تُحدَّث كلمة المرور إن كان الأدمن موجودًا، حتى لا يُعاد تعيينها عند إعادة البذر
  const passwordHash = await bcrypt.hash(adminPassword, 12);
  await prisma.user.upsert({
    where: { phone: adminPhone },
    update: { name: 'مدير النظام', role: Role.ADMIN, branchId: mainBranchId },
    create: { phone: adminPhone, passwordHash, name: 'مدير النظام', role: Role.ADMIN, branchId: mainBranchId },
  });
  // في الإنتاج لا تُطبع كلمة المرور إطلاقًا
  if (isProduction) {
    console.log(`  admin: ${adminPhone} (كلمة المرور من ADMIN_INITIAL_PASSWORD)`);
  } else {
    console.log(`  admin: ${adminPhone} / ${adminPassword}`);
  }

  // في الإنتاج يُنشأ الأدمن الرئيسي فقط — باقي الحسابات تُنشأ عبر واجهة المستخدمين (أكثر أمانًا)
  if (isProduction) {
    console.log('  (إنتاج) تم تخطي حسابات الأدمن الإضافية والكاشير الافتراضية');
  } else {
    // Two extra admins for live/broadcast testing
    const liveAdmins = [
      { phone: '01060000001', name: 'أدمن مباشر 1' },
      { phone: '01060000002', name: 'أدمن مباشر 2' },
    ];
    for (const a of liveAdmins) {
      await prisma.user.upsert({
        where: { phone: a.phone },
        update: { passwordHash, name: a.name, role: Role.ADMIN, branchId: mainBranchId, isActive: true },
        create: { phone: a.phone, passwordHash, name: a.name, role: Role.ADMIN, branchId: mainBranchId },
      });
      console.log(`  admin: ${a.phone} / ${adminPassword}`);
    }

    // Cashiers for other branches
    for (const [name, bid] of Object.entries(branchMap)) {
      if (bid === mainBranchId) continue;
      const phone = `01100000${bid.toString().padStart(2, '0')}`;
      const pwHash = await bcrypt.hash('Cashier@123', 12);
      await prisma.user.upsert({
        where: { phone },
        update: { passwordHash: pwHash, name: `كاشير ${name}`, role: Role.CASHIER, branchId: bid },
        create: { phone, passwordHash: pwHash, name: `كاشير ${name}`, role: Role.CASHIER, branchId: bid },
      });
    }
    console.log('✅ Seed complete');
  }
}

const suppliersSeed = [
  { name: 'محمد حسين', phone: '01011112222', address: 'القاهرة، مصر' },
  { name: 'أحمد علي', phone: '01022223333', address: 'الإسكندرية، مصر' },
  { name: 'محمود سعيد', phone: '01033334444', address: 'الجيزة، مصر' },
  { name: 'خالد محمود', phone: '01044445555', address: 'الرياض، السعودية' },
  { name: 'علي حسن', phone: '01055556666', address: 'جدة، السعودية' },
];

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });