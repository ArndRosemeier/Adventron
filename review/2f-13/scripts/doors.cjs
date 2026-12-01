// node doors.cjs follow-data.json — vertical steps per frame, and feet while the pelvis drops (sitting down).
const d = require(process.argv[2]);
const s = d.s; const t0 = s[0].t, T = (x) => (x.t - t0) / 1000;
// 1. per-frame y change of root and pelvis; list the biggest, with xz movement
const ys = [];
for (let i = 1; i < s.length; i++) {
  const a = s[i - 1], b = s[i];
  ys.push({ t: T(b), dy: b.y - a.y, dp: b.bones.pelvis[1] - a.bones.pelvis[1], dt: b.t - a.t, x: b.x, z: b.z });
}
const big = [...ys].sort((p, q) => Math.abs(q.dy) - Math.abs(p.dy)).slice(0, 5);
console.log('largest root y change per frame:', big.map((e) => `${e.t.toFixed(2)}s ${(e.dy * 100).toFixed(1)}cm (pelvis ${(e.dp * 100).toFixed(1)}cm, dt ${e.dt.toFixed(0)}ms)`).join(' | '));
const bigP = [...ys].sort((p, q) => Math.abs(q.dp) - Math.abs(p.dp)).slice(0, 3);
console.log('largest pelvis y change per frame:', bigP.map((e) => `${e.t.toFixed(2)}s ${(e.dp * 100).toFixed(1)}cm`).join(' | '));
// root y range changes (doors): times where y crosses levels
let lvl = s[0].y; const changes = [];
for (const x of s) if (Math.abs(x.y - lvl) > 0.3) { changes.push(`${T(x).toFixed(1)}s ${lvl.toFixed(2)}->${x.y.toFixed(2)}`); lvl = x.y; }
console.log('level changes (>30 cm):', changes.join(', ') || 'none');
// for each level change, the largest per-frame step within ±3 s
for (const c of changes) {
  const tc = Number(c.split('s')[0]);
  const w = ys.filter((e) => Math.abs(e.t - tc) < 3);
  const m = w.reduce((a, e) => (Math.abs(e.dy) > Math.abs(a.dy) ? e : a), { dy: 0 });
  const mp = w.reduce((a, e) => (Math.abs(e.dp) > Math.abs(a.dp) ? e : a), { dp: 0 });
  const dur = w.filter((e) => Math.abs(e.dy) > 0.002);
  console.log(`  near ${tc}s: max root step ${(m.dy * 100).toFixed(1)} cm at ${m.t?.toFixed(2)}s, max pelvis step ${(mp.dp * 100).toFixed(1)} cm; climb lasts ${dur.length ? (dur.at(-1).t - dur[0].t).toFixed(2) : 0}s over ${dur.length} frames`);
}
// 2. sitting down: windows where pelvis-root drops from > 0.8 to < 0.7 within 3 s
const sits = [];
for (let i = 1; i < s.length; i++) {
  const h = s[i].bones.pelvis[1] - s[i].y, h0 = s[i - 1].bones.pelvis[1] - s[i - 1].y;
  if (h0 >= 0.75 && h < 0.75) sits.push(T(s[i]));
}
for (const ts of sits) {
  const w = s.filter((x) => T(x) > ts - 2 && T(x) < ts + 2);
  let peak = { v: 0 };
  for (let i = 1; i < w.length; i++) {
    const a = w[i - 1], b = w[i], dt = (b.t - a.t) / 1000; if (dt < 0.005 || dt > 0.05) continue;
    for (const f of ['foot_l', 'foot_r']) {
      const v = Math.hypot(b.bones[f][0] - a.bones[f][0], b.bones[f][2] - a.bones[f][2]) / dt, h = b.bones[f][1] - b.y;
      if (v > peak.v) peak = { v, t: T(b), f, h };
    }
  }
  // duration over 0.15 m/s of that foot, and whether it was lifted (> 4 cm over its own lowest in the window)
  const low = Math.min(...w.map((x) => x.bones[peak.f][1] - x.y));
  let n = 0, tStart = null, tEnd = null, lifted = 0;
  for (let i = 1; i < w.length; i++) {
    const a = w[i - 1], b = w[i], dt = (b.t - a.t) / 1000; if (dt < 0.005 || dt > 0.05) continue;
    const v = Math.hypot(b.bones[peak.f][0] - a.bones[peak.f][0], b.bones[peak.f][2] - a.bones[peak.f][2]) / dt;
    if (v > 0.15) { n++; tStart ??= T(b); tEnd = T(b); lifted = Math.max(lifted, b.bones[peak.f][1] - b.y - low); }
  }
  console.log(`sit-down at ${ts.toFixed(1)}s: peak foot ${peak.v.toFixed(2)} m/s (${peak.f} at ${peak.t?.toFixed(2)}s), over 0.15 m/s for ${tStart != null ? (tEnd - tStart).toFixed(2) : 0}s (${n} frames); foot lifted up to ${(lifted * 100).toFixed(1)} cm above its lowest -> ${lifted > 0.04 ? 'a step' : 'planted (slide)'}`);
}
