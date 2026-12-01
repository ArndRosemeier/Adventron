// A day with Brannoc: one page per sampled hour, a short bone log and shots from near him. node day.mjs <out> hours...
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const { launch, NO_VSYNC } = await import('file:///C:/Projekte/Adventron/tools/shot/launch.mjs');
const out = process.argv[2], hours = process.argv.slice(3).map(Number), SECS = Number(process.env.SECS ?? 20);
mkdirSync(out, { recursive: true });
const { server, base, browser } = await launch({ headed: false, args: ['--use-angle=d3d11', ...NO_VSYNC] });
const report = [];
for (const hour of hours) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => { if (['error'].includes(m.type())) logs.push(m.text()); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(base + `?gl&hud&seed=adventron&title=0&hour=${hour}&weather=fair`);
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000 });
  await page.addStyleTag({ content: '#loading{display:none!important}' });
  // hero near the smithy first so the town wakes, then find Brannoc
  await page.evaluate(() => window.game.player.goTo([53.3, 8405.6]));
  let ok = true;
  try { await page.waitForFunction(() => { let v = false; window.game.view.scene.traverse((o) => { if (o.name === 'brannoc' && o.visible) v = true; }); return v; }, null, { timeout: 60000 }); } catch { ok = false; }
  const hud0 = await page.evaluate(() => (document.body.innerText.match(/Brannoc:[^\n]*/) || [''])[0]);
  if (!ok) { report.push({ hour, hud: hud0, note: 'Brannoc not drawn near the smithy' }); await page.close(); continue; }
  await page.evaluate(() => {
    const g = window.game; window.__s = [];
    const find = () => { let b = null; g.view.scene.traverse((o) => { if (o.name === 'brannoc' && o.isGroup) b = o; }); return b; };
    const tick = () => { const b = find(); if (b) { const B = {}; b.traverse((o) => { if (o.isBone && /^(foot_[lr]|pelvis|head)$/.test(o.name)) { const v = o.getWorldPosition(o.position.clone()); B[o.name] = [v.x, v.y, v.z]; } if (o.isMesh && /^arm (hammer|tongs)$/.test(o.name)) B[o.name] = 1; }); window.__s.push({ t: performance.now(), x: b.position.x, y: b.position.y, z: b.position.z, yaw: b.rotation.y, vis: b.visible, B }); } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    window.__cam = (side, dist, h) => { const b = find(); if (!b) return false; const yaw = b.rotation.y + side, P = b.position, cx = P.x + Math.sin(yaw) * dist, cz = P.z + Math.cos(yaw) * dist, cy = P.y + h; g.player.flying = true; const tx = P.x - cx, tz = P.z - cz, ty = P.y + 0.9 - cy, pitch = Math.atan2(ty, Math.hypot(tx, tz)) * 180 / Math.PI; for (const sgn of [1, -1]) for (const off of [0, 180]) { const yd = sgn * Math.atan2(tx, tz) * 180 / Math.PI + off; g.player.goTo([cx, cy, cz], [yd, pitch]); g.player.update(0.0001); const d = g.view.camera.getWorldDirection(g.view.camera.position.clone()); if ((d.x * tx + d.z * tz) / Math.hypot(tx, tz) > 0.9) return true; } return false; };
  });
  const start = Date.now(); let n = 0;
  while (Date.now() - start < SECS * 1000) {
    if (await page.evaluate((side) => window.__cam(side, 2.4, 1.9), Number(process.env.CSIDE ?? 0.7))) await page.screenshot({ path: join(out, `h${String(hour).padStart(5, '0')}-${String(n).padStart(2, '0')}.png`) });
    n++; await page.waitForTimeout(Math.max(0, start + n * 5000 - Date.now()));
  }
  const res = await page.evaluate(() => {
    const s = window.__s; if (s.length < 2) return null;
    let slideAt = null, over = 0; let maxJ = 0, maxY = 0, slide = 0, still = 0, moved = 0, tools = new Set();
    for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i], dt = (b.t - a.t) / 1000; if (dt <= 0 || dt > 0.05) continue; maxJ = Math.max(maxJ, Math.hypot(b.x - a.x, b.z - a.z)); maxY = Math.max(maxY, Math.abs(b.y - a.y)); const rs = Math.hypot(b.x - a.x, b.z - a.z) / dt; if (rs > 0.05) moved++; else still++; for (const f of ['foot_l', 'foot_r']) { if (!a.B[f] || !b.B[f]) continue; const h = b.B[f][1] - b.y, vs = Math.abs(b.B[f][1] - a.B[f][1]) / dt; if (h > 0.14 || vs > 0.1 || rs > 0.3) continue; const v = Math.hypot(b.B[f][0] - a.B[f][0], b.B[f][2] - a.B[f][2]) / dt; if (v > slide) { slide = v; slideAt = { t: +((b.t - s[0].t) / 1000).toFixed(2), foot: f, h: +h.toFixed(3), rootSpeed: +rs.toFixed(2), dtMs: +(dt * 1000).toFixed(1), over015: 0 }; } if (v > 0.15) over++; } for (const k of Object.keys(b.B)) if (k.startsWith('arm')) tools.add(k); }
    const hd = s.map((x) => x.B.head ? x.B.head[1] - x.y : 0);
    return { frames: s.length, maxJumpXZ: +maxJ.toFixed(3), maxStepY: +maxY.toFixed(3), maxPlantedSlide: +slide.toFixed(2), slideAt, plantedFramesOver015: over, movingFrac: +(moved / (moved + still)).toFixed(2), headMin: +Math.min(...hd).toFixed(2), headMax: +Math.max(...hd).toFixed(2), tools: [...tools], pos: [+s.at(-1).x.toFixed(1), +s.at(-1).y.toFixed(2), +s.at(-1).z.toFixed(1)] };
  });
  const hud1 = await page.evaluate(() => (document.body.innerText.match(/Brannoc:[^\n]*/) || [''])[0]);
  report.push({ hour, hud: hud0.replace(/ · Wenna.*/, ''), hudEnd: hud1.replace(/ · Wenna.*/, ''), ...res, errors: logs.slice(0, 3) });
  console.log(JSON.stringify(report.at(-1)));
  await page.close();
}
writeFileSync(join(out, 'day.json'), JSON.stringify(report, null, 1));
await browser.close(); await server.close(); process.exit(0);
