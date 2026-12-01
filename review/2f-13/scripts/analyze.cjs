const d = require(process.argv[2]);
const floor = Number(process.argv[3] ?? 13.9);
const names = [...new Set(d.samples.map((s) => s.name))].filter((n) => n !== 'hero');
for (const name of names) {
  const s = d.samples.filter((x) => x.name === name);
  if (!s.length) continue;
  const t0 = s[0].t;
  console.log(`== ${name} ${s.length} samples`);
  // timeline per 0.5s: pos, speed, yaw, foot heights above floor, place.y
  let prev = null;
  const rows = [];
  for (const x of s) {
    if (prev && x.t - prev.t < 500) continue;
    const sp = prev ? Math.hypot(x.x - prev.x, x.z - prev.z) / ((x.t - prev.t) / 1000) : 0;
    const fl = x.bones.foot_l?.[1] - floor, fr = x.bones.foot_r?.[1] - floor;
    const hr = x.bones.hand_r, hl = x.bones.hand_l;
    rows.push(`${((x.t - t0) / 1000).toFixed(1).padStart(5)}s pos ${x.x.toFixed(2)},${x.z.toFixed(2)} y ${x.y.toFixed(2)} yaw ${(x.yaw * 57.3).toFixed(0).padStart(4)} sp ${sp.toFixed(2)} footL ${fl?.toFixed(3)} footR ${fr?.toFixed(3)} handR.y ${(hr?.[1] - floor).toFixed(2)} handL.y ${(hl?.[1] - floor).toFixed(2)}`);
    prev = x;
  }
  console.log(rows.join('\n'));
  // per-frame foot slide: frames where root nearly still and foot near its min height; horizontal foot speed
  let slides = [];
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i], dt = (b.t - a.t) / 1000;
    if (dt <= 0 || dt > 0.1) continue;
    const rootSp = Math.hypot(b.x - a.x, b.z - a.z) / dt;
    const yawRate = Math.abs(b.yaw - a.yaw) / dt;
    for (const f of ['foot_l', 'foot_r']) {
      if (!a.bones[f] || !b.bones[f]) continue;
      const h = b.bones[f][1] - floor;
      const fsp = Math.hypot(b.bones[f][0] - a.bones[f][0], b.bones[f][2] - a.bones[f][2]) / dt;
      const vsp = Math.abs(b.bones[f][1] - a.bones[f][1]) / dt;
      slides.push({ t: (b.t - t0) / 1000, f, h, fsp, vsp, rootSp, yawRate });
    }
  }
  const minH = Number(process.env.MINH ?? Math.min(...slides.map((x) => x.h)));
  // planted: foot within 3 cm of its lowest and vertical speed small
  const planted = slides.filter((x) => x.h < minH + 0.03 && x.vsp < 0.1);
  const bad = planted.filter((x) => x.fsp > 0.25);
  const turnBad = bad.filter((x) => x.rootSp < 0.3);
  console.log('slides while root slow (<0.3 m/s, i.e. stopping/turning on spot):', turnBad.length, JSON.stringify(turnBad.slice(0,30).map(x=>[x.t.toFixed(2),x.f,x.fsp.toFixed(2),x.rootSp.toFixed(2),(x.yawRate*57.3).toFixed(0)])));
  console.log(`lowest foot bone above floor ${minH.toFixed(3)} m; planted frames ${planted.length}, of which foot moving >0.25 m/s horizontally: ${bad.length}`);
  const byT = {};
  for (const b of bad) { const k = b.t.toFixed(0); byT[k] = Math.max(byT[k] ?? 0, b.fsp); }
  console.log('slide seconds (max foot m/s):', JSON.stringify(byT));
  // pose snaps: big per-frame jumps of any bone relative to root
  const snaps = [];
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i], dt = (b.t - a.t) / 1000;
    if (dt <= 0 || dt > 0.05) continue;
    for (const k of Object.keys(b.bones)) {
      if (!a.bones[k]) continue;
      const ra = [a.bones[k][0] - a.x, a.bones[k][1] - a.y, a.bones[k][2] - a.z], rb = [b.bones[k][0] - b.x, b.bones[k][1] - b.y, b.bones[k][2] - b.z];
      const dist = Math.hypot(rb[0] - ra[0], rb[1] - ra[1], rb[2] - ra[2]);
      if (dist > 0.12) snaps.push(`${((b.t - t0) / 1000).toFixed(2)}s ${k} ${dist.toFixed(2)}m in one frame`);
    }
    const dy = Math.abs(b.yaw - a.yaw); if (dy > 0.35 && dy < 6) snaps.push(`${((b.t - t0) / 1000).toFixed(2)}s root yaw jumps ${(dy * 57.3).toFixed(0)} deg in one frame`);
    const dp = Math.hypot(b.x - a.x, b.z - a.z); if (dp > 0.15) snaps.push(`${((b.t - t0) / 1000).toFixed(2)}s root jumps ${dp.toFixed(2)} m in one frame`);
  }
  console.log(`snaps (${snaps.length}):\n${snaps.slice(0, 40).join('\n')}`);
}

