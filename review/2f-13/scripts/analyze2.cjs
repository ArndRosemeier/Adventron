// node analyze2.cjs data.json [floor]
const d = require(process.argv[2]);
const floor = Number(process.argv[3] ?? 13.9);
const s = d.samples.filter((x) => x.name === 'bodies:smith');
const t0 = s[0].t, T = (x) => ((x.t - t0) / 1000);
// timeline every 1 s
let prev = null; const rows = [];
for (const x of s) {
  if (prev && x.t - prev.t < 1000) continue;
  const sp = prev ? Math.hypot(x.x - prev.x, x.z - prev.z) / ((x.t - prev.t) / 1000) : 0;
  const B = x.bones, h = (k) => B[k] ? (B[k][1] - floor).toFixed(2) : '-';
  rows.push(`${T(x).toFixed(1).padStart(5)}s pos ${x.x.toFixed(2)},${x.z.toFixed(2)} yaw ${(x.yaw * 57.3 % 360).toFixed(0).padStart(4)} sp ${sp.toFixed(2)} feet ${h('foot_l')}/${h('foot_r')} pelvis ${h('pelvis')} head ${h('head')} hands ${h('hand_l')}/${h('hand_r')}`);
  prev = x;
}
console.log(rows.join('\n'));
// ankles below floor
const below = s.filter((x) => Math.min(x.bones.foot_l[1], x.bones.foot_r[1]) - floor < 0.03);
console.log(`\nfoot bones < 3 cm above floor: ${below.length} frames${below.length ? ` (${T(below[0]).toFixed(2)}-${T(below.at(-1)).toFixed(2)} s, lowest ${(Math.min(...below.map((x) => Math.min(x.bones.foot_l[1], x.bones.foot_r[1]))) - floor).toFixed(3)} m)` : ''}`);
const stand = s.map((x) => Math.min(x.bones.foot_l[1], x.bones.foot_r[1]) - floor).sort((a, b) => a - b);
console.log(`lowest foot bone overall ${stand[0].toFixed(3)} m, 5th pct ${stand[Math.floor(stand.length * 0.05)].toFixed(3)}, median ${stand[stand.length >> 1].toFixed(3)}`);
// lying: pelvis height when pelvis < 0.8 m and root still
const lying = s.filter((x) => x.bones.pelvis && x.bones.pelvis[1] - floor < 0.85);
if (lying.length) {
  const ph = lying.map((x) => x.bones.pelvis[1] - floor).sort((a, b) => a - b);
  const last = s.slice(-60);
  console.log(`pelvis below 0.85 m: ${lying.length} frames ${T(lying[0]).toFixed(1)}-${T(lying.at(-1)).toFixed(1)} s; min ${ph[0].toFixed(3)}, median ${ph[ph.length >> 1].toFixed(3)}; final-second pelvis ${(last.reduce((a, x) => a + x.bones.pelvis[1], 0) / last.length - floor).toFixed(3)} head ${(last.reduce((a, x) => a + x.bones.head[1], 0) / last.length - floor).toFixed(3)} feet ${(last.reduce((a, x) => a + x.bones.foot_l[1], 0) / last.length - floor).toFixed(3)}/${(last.reduce((a, x) => a + x.bones.foot_r[1], 0) / last.length - floor).toFixed(3)} hands ${(last.reduce((a, x) => a + x.bones.hand_l[1], 0) / last.length - floor).toFixed(3)}`);
}
// hammer vs head: min distance from any hammer bbox corner / segment to head bone
const hs = s.filter((x) => x.bones.hammerBox && x.bones.head);
if (hs.length) {
  let worst = { d: 9 };
  const ds = [];
  for (const x of hs) {
    const H = x.bones.head;
    // sample points inside the hammer bbox (corners + centre + edge midpoints)
    const c = x.bones.hammerBox; let dmin = 9;
    const pts = [...c];
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) pts.push([(c[i][0] + c[j][0]) / 2, (c[i][1] + c[j][1]) / 2, (c[i][2] + c[j][2]) / 2]);
    for (const p of pts) dmin = Math.min(dmin, Math.hypot(p[0] - H[0], p[1] - H[1], p[2] - H[2]));
    ds.push(dmin);
    if (dmin < worst.d) worst = { d: dmin, t: T(x) };
  }
  ds.sort((a, b) => a - b);
  console.log(`hammer frames ${hs.length}: closest any hammer point to head bone ${worst.d.toFixed(3)} m at ${worst.t.toFixed(2)} s; 1st pct ${ds[Math.floor(ds.length * 0.01)].toFixed(3)}, frames < 0.15 m: ${ds.filter((v) => v < 0.15).length}, < 0.20 m: ${ds.filter((v) => v < 0.2).length}`);
  const hb = hs.map((x) => x.bones.hammerBox.reduce((m, p) => Math.max(m, p[1]), -1e9) - x.bones.head[1]);
  console.log(`hammer top minus head bone height: max ${Math.max(...hb).toFixed(3)} m`);
}
// planted-foot slide while root slow (stop/turn): foot within 3 cm of standing height, vertical speed < 0.1
const standH = Number(process.env.MINH ?? stand[Math.floor(stand.length * 0.3)]);
const ev = [];
for (let i = 1; i < s.length; i++) {
  const a = s[i - 1], b = s[i], dt = (b.t - a.t) / 1000;
  if (dt <= 0 || dt > 0.1) continue;
  const rootSp = Math.hypot(b.x - a.x, b.z - a.z) / dt, yawRate = Math.abs(b.yaw - a.yaw) / dt;
  for (const f of ['foot_l', 'foot_r']) {
    const h = b.bones[f][1] - floor, vsp = Math.abs(b.bones[f][1] - a.bones[f][1]) / dt;
    if (h > standH + 0.03 || vsp > 0.1) continue;
    const fsp = Math.hypot(b.bones[f][0] - a.bones[f][0], b.bones[f][2] - a.bones[f][2]) / dt;
    if (rootSp < 0.3) ev.push({ t: T(b), f, fsp, rootSp, yawRate });
  }
}
const groups = [];
for (const e of ev) { const g = groups.at(-1); if (g && e.t - g.t1 < 1.0) { g.t1 = e.t; g.max = Math.max(g.max, e.fsp); g.n++; if (e.fsp > 0.15) g.over++; g.yaw = Math.max(g.yaw, e.yawRate); } else groups.push({ t0: e.t, t1: e.t, max: e.fsp, n: 1, over: e.fsp > 0.15 ? 1 : 0, yaw: e.yawRate }); }
console.log(`\nplanted-foot (h<${(standH + 0.03).toFixed(3)}) slide while root < 0.3 m/s, by episode (standing height ${standH.toFixed(3)}):`);
for (const g of groups.filter((g) => g.yaw > 0.5 || g.max > 0.15)) console.log(`  ${g.t0.toFixed(1)}-${g.t1.toFixed(1)} s: max foot ${g.max.toFixed(2)} m/s, frames >0.15 m/s ${g.over}/${g.n}, max turn ${(g.yaw * 57.3).toFixed(0)} deg/s`);
const f = d.frames.slice(60).sort((a, b) => a - b);
console.log(`frames: median ${f[f.length >> 1].toFixed(1)} ms`);
