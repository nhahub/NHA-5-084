// Read-path latency + concurrent-load benchmark against the optimized layer.
const BASE = 'http://localhost:5555/api';
const H0 = { 'Content-Type': 'application/json' };

const login = await fetch(BASE + '/auth/login', {
  method: 'POST', headers: H0,
  body: JSON.stringify({ phone: '01111111111', password: 'Admin@123' }),
}).then((r) => r.json());
const H = { Authorization: 'Bearer ' + login.accessToken };

const now = new Date();
const from = new Date(now.getFullYear(), 0, 1).toISOString();
const to = now.toISOString();

const targets = [
  ['dashboard (all branches, today)', BASE + '/dashboard/summary'],
  ['detailed report (branch1, YTD)', BASE + '/branches/1/reports/detailed?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to)],
  ['profit report (branch1, YTD)', BASE + '/branches/1/reports/profit?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to)],
  ['sales list (branch1, page 1)', BASE + '/branches/1/sales?limit=20'],
  ['silver avg-cost (branch1)', BASE + '/branches/1/silver/avg-cost'],
  ['silver logs (branch1, page 1)', BASE + '/branches/1/silver/log?limit=20'],
  ['summary (branch1, today)', BASE + '/branches/1/reports/summary'],
];

console.log('== single-call latency (best of 3) ==');
for (const [name, url] of targets) {
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    const r = await fetch(url, { headers: H });
    const dt = performance.now() - t0;
    if (r.status !== 200) { best = -1; break; }
    if (dt < best) best = dt;
  }
  console.log(`  ${name}: ${best < 0 ? 'ERR' : best.toFixed(1) + ' ms'}`);
}

console.log('== concurrent read load: 8 parallel x 6 endpoints (48 req) ==');
const load = [];
for (let round = 0; round < 8; round++) {
  for (const [, url] of targets) load.push(fetch(url, { headers: H }));
}
const t0 = performance.now();
const results = await Promise.all(load);
const wall = performance.now() - t0;
const latencies = results.map((r) => r.status);
const okCount = latencies.filter((s) => s === 200).length;
const errCount = latencies.length - okCount;
const times = [];
for (let i = 0; i < results.length; i++) { times.push(Number(results[i].headers.get('x-response-time') || 0)); }
console.log(`  wall: ${wall.toFixed(0)} ms | ok: ${okCount}/${results.length} | errors: ${errCount}`);

// echo: measure throughput of read path only (no writes) — safe
console.log('== sustained read throughput: 200 dashboard calls ==');
const t1 = performance.now();
const burst = [];
for (let i = 0; i < 200; i++) burst.push(fetch(BASE + '/dashboard/summary', { headers: H }));
const burstRes = await Promise.all(burst);
const burstMs = performance.now() - t1;
console.log(`  200 calls in ${burstMs.toFixed(0)} ms => ${(200 / (burstMs / 1000)).toFixed(1)} req/s`);

console.log('\nbenchmark done');