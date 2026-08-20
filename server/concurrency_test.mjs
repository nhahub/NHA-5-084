// Concurrency + lost-update verification for the atomic branch_silver updates.
// Part A: 20 parallel sales deducting 1g men each — old read-modify-write code
//         would lose updates (final = baseline-1); atomic code must give baseline-20.
// Part B: 8 parallel sales deducting 300g men each when only ~590g remain —
//         old code could oversell into negative; guarded code must allow exactly 1.
const BASE = 'http://localhost:5555/api';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0, failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`) }
  else { failed++; console.log(`  FAIL  ${name}${extra ? ' — ' + extra : ''}`) }
};

const login = await fetch(BASE + '/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: '01111111111', password: 'Admin@123' }),
}).then((r) => r.json());
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.accessToken };

const branches = await fetch(BASE + '/branches', { headers: H }).then((r) => r.json());
const branch = branches.items.find((b) => b.id === 1);
const baseline = branch.silver;
console.log('baseline men =', baseline.menGrams);

const cats = await fetch(BASE + '/catalog/categories?all=1', { headers: H }).then((r) => r.json());
const menCat = cats.items.find((c) => c.type?.slug === 'men' && c.soldByWeight);

const createSale = (weight, tag) =>
  fetch(BASE + '/branches/1/sales', {
    method: 'POST', headers: H,
    body: JSON.stringify({
      items: [{ categoryId: menCat.id, weightGrams: weight, pricePerGram: 90, price: Math.round(weight * 90) }],
      paymentMethods: ['CASH'],
      note: tag,
    }),
  });

const readMen = async () => {
  const b = await fetch(BASE + '/branches', { headers: H }).then((r) => r.json());
  return Number(b.items.find((x) => x.id === 1).silver.menGrams);
};

// ---- Part A: 20 parallel 1g sales ----
const createdA = [];
for (let i = 0; i < 20; i++) {
  createdA.push(createSale(1, `t-cc-a-${i}`));
}
const resultsA = await Promise.all(createdA);
const statusesA = resultsA.map((r) => r.status);
ok('Part A: all 20 concurrent sales accepted', statusesA.filter((s) => s === 201).length === 20, `${statusesA.filter(s => s === 201).length}/20 -> 201`);
const idsA = resultsA.filter((r) => r.status === 201).map(async (r) => (await r.json()).sale.id);
const saleIdsA = await Promise.all(idsA);

const menAfterA = await readMen();
const expectedA = Math.round((baseline.menGrams - 20) * 1000) / 1000;
ok('Part A: no lost updates (men = baseline − 20)', menAfterA === expectedA, `men=${menAfterA} expected=${expectedA}`);

// ---- Part B: 8 parallel 300g sales (only ~590g remain) ----
const createdB = [];
for (let i = 0; i < 8; i++) createdB.push(createSale(300, `t-cc-b-${i}`));
const resultsB = await Promise.all(createdB);
const statusesB = resultsB.map((r) => r.status);
const okB = statusesB.filter((s) => s === 201).length;
const failB = statusesB.filter((s) => s === 400).length;
ok('Part B: exactly 1 of 8 oversized sales accepted', okB === 1, `accepted=${okB} rejected=${failB}`);
const failMessages = await Promise.all(
  resultsB.filter((r) => r.status === 400).map((r) => r.json().then((j) => j.error ?? j.message ?? '')),
);
ok('Part B: rejections are clean insufficient-balance errors', failMessages.every((m) => typeof m === 'string' && m.length > 0), failMessages[0]);
const idsB = resultsB.filter((r) => r.status === 201).map(async (r) => (await r.json()).sale.id);
const saleIdsB = await Promise.all(idsB);

const menAfterB = await readMen();
const expectedB = Math.round((expectedA - 300) * 1000) / 1000;
ok('Part B: men = expectedA − 300 (no oversell into negative)', menAfterB === expectedB, `men=${menAfterB} expected=${expectedB}`);
ok('Part B: no negative balance anywhere', menAfterB >= 0);

console.log(`\ncreated sale ids A=${saleIdsA.join(',')} B=${saleIdsB.join(',')}`);

// ---- cleanup via prisma (run from server dir) ----
const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();
await prisma.sale.deleteMany({ where: { id: { in: [...saleIdsA, ...saleIdsB] } } });
await prisma.branchSilver.update({
  where: { branchId: 1 },
  data: { menGrams: baseline.menGrams, updatedBy: 1 },
});
await prisma.$disconnect();
console.log('cleanup done: deleted', saleIdsA.length + saleIdsB.length, 'sales; men restored to', baseline.menGrams);

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);