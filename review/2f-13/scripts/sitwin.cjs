// node sitwin.cjs data.json t0 t1 [bodies]  — per-frame feet in a window: horizontal speed, height above floor, pelvis
const d = require(process.argv[2]);
const a0 = Number(process.argv[3]), a1 = Number(process.argv[4]);
const bodies = process.argv[5] === 'bodies';
const s = bodies ? d.samples.filter((x) => x.name === 'bodies:smith') : d.s;
const t0 = s[0].t, T = (x) => (x.t - t0) / 1000;
const floorOf = (x) => (bodies ? 13.9 : x.y);
let peak = { v: 0 }; const over = { foot_l: [], foot_r: [] };
const rows = [];
for (let i = 1; i < s.length; i++) {
  const a = s[i - 1], b = s[i], t = T(b), dt = (b.t - a.t) / 1000;
  if (t < a0 || t > a1 || dt < 0.005) continue;
  const r = { t, pel: b.bones.pelvis[1] - floorOf(b), root: Math.hypot(b.x - a.x, b.z - a.z) / dt };
  for (const f of ['foot_l', 'foot_r']) {
    const v = Math.hypot(b.bones[f][0] - a.bones[f][0], b.bones[f][2] - a.bones[f][2]) / dt, h = b.bones[f][1] - floorOf(b);
    r[f] = [v, h];
    if (v > 0.15) over[f].push({ t, v, h });
    if (v > peak.v) peak = { v, t, f, h };
  }
  rows.push(r);
}
const lowH = { foot_l: Math.min(...rows.map((r) => r.foot_l[1])), foot_r: Math.min(...rows.map((r) => r.foot_r[1])) };
console.log(`window ${a0}-${a1}s: pelvis ${rows[0].pel.toFixed(2)} -> ${rows.at(-1).pel.toFixed(2)} m; lowest foot heights L ${lowH.foot_l.toFixed(3)} R ${lowH.foot_r.toFixed(3)}`);
console.log(`peak foot speed ${peak.v.toFixed(2)} m/s (${peak.f} at ${peak.t.toFixed(2)}s, ${((peak.h - lowH[peak.f]) * 100).toFixed(1)} cm above its lowest)`);
for (const f of ['foot_l', 'foot_r']) {
  const o = over[f];
  if (!o.length) { console.log(`  ${f}: never over 0.15 m/s`); continue; }
  const planted = o.filter((e) => e.h - lowH[f] < 0.02), lifted = o.filter((e) => e.h - lowH[f] >= 0.02);
  const span = (arr) => (arr.length ? `${arr[0].t.toFixed(2)}-${arr.at(-1).t.toFixed(2)}s, ${arr.length} frames, max ${Math.max(...arr.map((e) => e.v)).toFixed(2)} m/s` : 'none');
  console.log(`  ${f}: moving >0.15 m/s planted (within 2 cm of its lowest): ${span(planted)}; lifted: ${span(lifted)}, lift up to ${(Math.max(...o.map((e) => e.h)) - lowH[f]).toFixed(3)} m`);
}
if (process.env.ROWS) for (const r of rows.filter((_, i) => i % Number(process.env.ROWS) === 0)) console.log(`${r.t.toFixed(2)} pel ${r.pel.toFixed(2)} root ${r.root.toFixed(2)} L ${r.foot_l[0].toFixed(2)}/${r.foot_l[1].toFixed(3)} R ${r.foot_r[0].toFixed(2)}/${r.foot_r[1].toFixed(3)}`);
