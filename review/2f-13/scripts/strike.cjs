// node strike.cjs data.json [floor] — the hammer blow at the anvil, from the bone log.
const d = require(process.argv[2]);
const floor = Number(process.argv[3] ?? 13.9);
const s = d.samples.filter((x) => x.name === 'bodies:smith' && x.bones.hammerBox);
const t0 = d.samples.find((x) => x.name === 'bodies:smith').t, T = (x) => (x.t - t0) / 1000;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (v) => Math.hypot(...v), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const ang = (a, b, c) => { const u = sub(a, b), v = sub(c, b); return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / len(u) / len(v)))) * 57.3; };
const yawOf = (v) => Math.atan2(v[0], v[2]) * 57.3;
const rows = [];
for (const x of s) {
  const B = x.bones;
  if (!B.thigh_l || !B.calf_l) continue;
  const kneeL = 180 - ang(B.thigh_l, B.calf_l, B.foot_l), kneeR = 180 - ang(B.thigh_r, B.calf_r, B.foot_r);
  const up = sub(B.neck_01 ?? B.head, B.pelvis); const lean = Math.acos(up[1] / len(up)) * 57.3;
  const sh = sub(B.upperarm_r, B.upperarm_l), hp = sub(B.thigh_r, B.thigh_l);
  let twist = yawOf(sh) - yawOf(hp); twist = ((twist + 540) % 360) - 180;
  const elbow = 180 - ang(B.upperarm_r, B.lowerarm_r, B.hand_r);
  const hMin = Math.min(...B.hammerBox.map((p) => p[1])) - floor;
  const tMin = B.tongsBox ? Math.min(...B.tongsBox.map((p) => p[1])) - floor : null;
  const handUp = B.hand_r[1] - B.upperarm_r[1];
  // hammer head (4 corners farthest from hand) vs skull centre
  const hr = B.hand_r, c = B.hammerBox.map((p) => [p, Math.hypot(p[0] - hr[0], p[1] - hr[1], p[2] - hr[2])]).sort((a, b) => b[1] - a[1]).slice(0, 4).map((q) => q[0]);
  const hc = [0, 1, 2].map((i) => c.reduce((a, p) => a + p[i], 0) / 4);
  const skull = [B.head[0], B.head[1] + 0.09, B.head[2]];
  const headGap = len(sub(hc, skull));
  const hcY = hc[1] - floor, headY = B.head[1] - floor;
  rows.push({ t: T(x), kneeL, kneeR, lean, twist, elbow, hMin, tMin, handUp, headGap, hcY, headY, pelvisY: B.pelvis[1] - floor });
}
if (!rows.length) { console.log('no hammer frames'); process.exit(0); }
const q = (k, p) => { const v = rows.map((r) => r[k]).filter((x) => x !== null).sort((a, b) => a - b); return v[Math.floor((v.length - 1) * p)]; };
const fmt = (k, n = 1) => `${k}: min ${q(k, 0).toFixed(n)} p50 ${q(k, 0.5).toFixed(n)} max ${q(k, 1).toFixed(n)}`;
console.log(`hammer frames ${rows.length}, ${rows[0].t.toFixed(1)}-${rows.at(-1).t.toFixed(1)} s`);
for (const k of ['kneeL', 'kneeR', 'lean', 'twist', 'elbow']) console.log('  ' + fmt(k) + ' deg');
for (const k of ['hMin', 'tMin', 'handUp', 'headGap', 'pelvisY']) console.log('  ' + fmt(k, 3) + ' m');
// blows: local minima of hammer-head height
const blows = [];
for (let i = 2; i < rows.length - 2; i++) { const r = rows[i]; if (r.hcY < rows[i - 1].hcY && r.hcY <= rows[i + 1].hcY && r.hcY < rows[i - 2].hcY && r.hcY <= rows[i + 2].hcY && (!blows.length || r.t - blows.at(-1).t > 0.4)) blows.push(r); }
const tops = [];
for (let i = 2; i < rows.length - 2; i++) { const r = rows[i]; if (r.hcY > rows[i - 1].hcY && r.hcY >= rows[i + 1].hcY && (!tops.length || r.t - tops.at(-1).t > 0.4)) tops.push(r); }
console.log(`blows ${blows.length}; at impact: hammer lowest point minus tongs lowest point (work on anvil face) p50 ${(blows.map((b) => b.hMin - (b.tMin ?? NaN)).sort((a, b) => a - b)[blows.length >> 1] ?? NaN).toFixed(3)} m, range ${Math.min(...blows.map((b) => b.hMin - b.tMin)).toFixed(3)}..${Math.max(...blows.map((b) => b.hMin - b.tMin)).toFixed(3)}`);
const avg = (arr, k) => arr.reduce((a, r) => a + r[k], 0) / arr.length;
console.log(`at impact (avg): kneeL ${avg(blows, 'kneeL').toFixed(1)} kneeR ${avg(blows, 'kneeR').toFixed(1)} lean ${avg(blows, 'lean').toFixed(1)} twist ${avg(blows, 'twist').toFixed(1)} elbow ${avg(blows, 'elbow').toFixed(1)} pelvisY ${avg(blows, 'pelvisY').toFixed(3)}`);
console.log(`at top    (avg): kneeL ${avg(tops, 'kneeL').toFixed(1)} kneeR ${avg(tops, 'kneeR').toFixed(1)} lean ${avg(tops, 'lean').toFixed(1)} twist ${avg(tops, 'twist').toFixed(1)} elbow ${avg(tops, 'elbow').toFixed(1)} pelvisY ${avg(tops, 'pelvisY').toFixed(3)} hammer head ${avg(tops, 'hcY').toFixed(2)} m vs head bone ${avg(tops, 'headY').toFixed(2)} m, gap to skull ${avg(tops, 'headGap').toFixed(3)} m`);
const iv = blows.slice(1).map((b, i) => b.t - blows[i].t).filter((x) => x < 2);
console.log(`blow interval p50 ${iv.sort((a, b) => a - b)[iv.length >> 1]?.toFixed(2)} s`);
