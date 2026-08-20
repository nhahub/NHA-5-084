import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const systemTypes = [
  { name: 'رجالي', slug: 'men' },
  { name: 'حريمي', slug: 'women' },
  { name: 'محايد', slug: 'not-specific' },
] as const;

const categoriesByType: Record<string, { name: string; slug: string; soldByWeight: boolean }[]> = {
  men: [
    { name: 'سلاسل', slug: 'chains', soldByWeight: true },
    { name: 'خواتم', slug: 'rings', soldByWeight: true },
    { name: 'انسيالات', slug: 'insials', soldByWeight: true },
    { name: 'دبل', slug: 'doubles', soldByWeight: true },
    { name: 'اساور', slug: 'bracelets', soldByWeight: true },
    { name: 'دلايات', slug: 'pendants', soldByWeight: true },
  ],
  women: [
    { name: 'سلاسل', slug: 'chains', soldByWeight: true },
    { name: 'خواتم', slug: 'rings', soldByWeight: true },
    { name: 'انسيالات', slug: 'insials', soldByWeight: true },
    { name: 'دبل', slug: 'doubles', soldByWeight: true },
    { name: 'اساور', slug: 'bracelets', soldByWeight: true },
    { name: 'دلايات', slug: 'pendants', soldByWeight: true },
    { name: 'بيرسنج', slug: 'piercing', soldByWeight: false },
    { name: 'حلقان', slug: 'earrings', soldByWeight: true },
  ],
  'not-specific': [{ name: 'ماديليات', slug: 'materials', soldByWeight: true }],
};

const workshopCategories = [
  { name: 'تضييق دبلة', slug: 'ring-sizing' },
  { name: 'فك لحام', slug: 'unweld' },
  { name: 'تركيب حجر', slug: 'stone-fitting' },
  { name: 'تصليح سلسلة', slug: 'chain-repair' },
  { name: 'تلميع', slug: 'polishing' },
];

async function main() {
  console.log('🌱 Seeding database...');

  const types: Record<string, number> = {};
  for (const t of systemTypes) {
    const created = await prisma.systemType.upsert({
      where: { slug: t.slug },
      update: { name: t.name },
      create: { name: t.name, slug: t.slug },
    });
    types[t.slug] = created.id;
    console.log(`  system_type: ${t.slug}`);
  }

  for (const [typeSlug, categories] of Object.entries(categoriesByType)) {
    for (const c of categories) {
      await prisma.category.upsert({
        where: { typeId_slug: { typeId: types[typeSlug], slug: c.slug } },
        update: { name: c.name, soldByWeight: c.soldByWeight },
        create: {
          typeId: types[typeSlug],
          name: c.name,
          slug: c.slug,
          categoryType: 'ITEM',
          soldByWeight: c.soldByWeight,
        },
      });
    }
  }
  console.log('  categories: ok');

  for (const c of workshopCategories) {
    const existing = await prisma.category.findFirst({
      where: { slug: c.slug, categoryType: 'WORKSHOP' },
    });
    if (existing) {
      await prisma.category.update({ where: { id: existing.id }, data: { name: c.name } });
    } else {
      await prisma.category.create({
        data: { name: c.name, slug: c.slug, categoryType: 'WORKSHOP' },
      });
    }
  }
  console.log('  workshop categories: ok');

  const branch = await prisma.branch.upsert({
    where: { name: 'الفرع الرئيسي' },
    update: {},
    create: { name: 'الفرع الرئيسي' },
  });
  console.log(`  branch: ${branch.name} (#${branch.id})`);

  await prisma.branchSilver.upsert({
    where: { branchId: branch.id },
    update: {},
    create: { branchId: branch.id, menGrams: 0, womenGrams: 0, kasrGrams: 0 },
  });

  const adminPhone = '01000000000';
  const adminPassword = 'Admin@123';
  const passwordHash = await bcrypt.hash(adminPassword, 12);

  const admin = await prisma.user.upsert({
    where: { phone: adminPhone },
    update: { name: 'مدير النظام', role: Role.ADMIN },
    create: {
      phone: adminPhone,
      passwordHash,
      name: 'مدير النظام',
      role: Role.ADMIN,
    },
  });

  await prisma.userBranch.upsert({
    where: { userId_branchId: { userId: admin.id, branchId: branch.id } },
    update: {},
    create: { userId: admin.id, branchId: branch.id },
  });

  console.log(`  admin user: ${adminPhone} / ${adminPassword}`);
  console.log('✅ Seed complete');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });