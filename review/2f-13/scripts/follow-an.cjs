// node follow-an.cjs follow-data.json — pose phases, root jumps and planted-foot slides of the followed body.
const d = require(process.argv[2]);
const s = d.s; const t0 = s[0].t, T = (x) => (x.t - t0) / 1000;
let q = null; const rows = [];
for (const x of s) {
  if (q && x.t - q.t < 2000) continue;
  const sp = q ? Math.hypot(x.x - q.x, x.z - q.z) / ((x.t - q.t) / 1000) : 0;
  rows.push(`${T(x).toFixed(0).padStart(3)}s ${x.x.toFixed(2)},${x.z.toFixed(2)} sp ${sp.toFixed(2)} pelvis ${(x.bones.pelvis[1] - x.y).toFixed(2)} head ${(x.bones.head[1] - x.y).toFixed(2)} hands ${(x.bones.hand_l[1] - x.y).toFixed(2)}/${(x.bones.hand_r[1] - x.y).toFixed(2)} feet ${(x.bones.foot_l[1] - x.y).toFixed(2)}/${(x.bones.foot_r[1] - x.y).toFixed(2)}`);
  q = x;
}
console.log(rows.join('\n'));
let maxJ = [0], maxP = [0];
const ev = [];
for (let i = 1; i < s.length; i++) {
  const a = s[i - 1], b = s[i], dt = (b.t - a.t) / 1000;
  if (dt <= 0 || dt > 0.05) continue;
  const j = Math.hypot(b.x - a.x, b.z - a.z); if (j > maxJ[0]) maxJ = [j, T(b)];
  const p = Math.hypot(...[0, 1, 2].map((k) => b.bones.pelvis[k] - a.bones.pelvis[k])); if (p > maxP[0]) maxP = [p, T(b)];
  const rs = j / dt;
  for (const f of ['foot_l', 'foot_r']) {
    const h = b.bones[f][1] - b.y, vs = Math.abs(b.bones[f][1] - a.bones[f][1]) / dt;
    if (h > Number(process.env.FOOTH ?? 0.14) || vs > 0.1) continue;
    const v = Math.hypot(b.bones[f][0] - a.bones[f][0], b.bones[f][2] - a.bones[f][2]) / dt;
    if (rs < 0.3) ev.push({ t: T(b), f, v, h });
  }
}
console.log(`max root move in a frame ${maxJ[0].toFixed(3)} m at ${maxJ[1]?.toFixed(1)} s; pelvis ${maxP[0].toFixed(3)} m at ${maxP[1]?.toFixed(1)} s`);
const groups = [];
for (const e of ev) { const g = groups.at(-1); if (g && e.t - g.t1 < 1) { g.t1 = e.t; g.max = Math.max(g.max, e.v); g.n++; if (e.v > 0.15) g.over++; } else groups.push({ t0: e.t, t1: e.t, max: e.v, n: 1, over: e.v > 0.15 ? 1 : 0 }); }
for (const g of groups.filter((g) => g.max > 0.15)) console.log(`  slide ${g.t0.toFixed(1)}-${g.t1.toFixed(1)} s: max ${g.max.toFixed(2)} m/s, ${g.over}/${g.n} frames over 0.15`);
console.log(`low-foot frames ${ev.length}, over 0.15 m/s: ${ev.filter((e) => e.v > 0.15).length}`);
