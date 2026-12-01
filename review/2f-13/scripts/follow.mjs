// Plain game: hero at the smithy, follow Brannoc for SECS seconds; bone log, shots, frame time. node follow.mjs <out>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const { launch, NO_VSYNC } = await import('file:///C:/Projekte/Adventron/tools/shot/launch.mjs');
const WHO = process.env.WHO ?? 'brannoc'; const out = process.argv[2], SECS = Number(process.env.SECS ?? 180);
mkdirSync(out, { recursive: true });
const { server, base, browser } = await launch({ headed: !process.env.HEADLESS, args: ['--use-angle=d3d11', ...NO_VSYNC] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(base + '?gl&hud&seed=adventron&title=0' + (process.env.HOUR ? '&hour=' + process.env.HOUR : '') + (process.env.WEATHER ? '&weather=' + process.env.WEATHER : ''));
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000 });
await page.addStyleTag({ content: '#loading{display:none!important}' }); await page.evaluate(([w, side, dist, h]) => { window.__who = w; window.__side = side; window.__dist = dist; window.__h = h; }, [WHO, process.env.CSIDE ?? '0.7', process.env.CDIST ?? '2.6', process.env.CH ?? '1.6']);
await page.evaluate(() => window.game.player.goTo([53.3, 8405.6]));
await page.waitForFunction(() => { let v = false; window.game.view.scene.traverse((o) => { if (o.name === window.__who && o.visible) v = true; }); return v; }, null, { timeout: 180000 });
await page.evaluate(() => {
  const g = window.game; window.__s = []; window.__f = []; let last = performance.now();
  const tick = (now) => {
    window.__f.push(now - last); last = now;
    let b = null; g.view.scene.traverse((o) => { if (o.name === window.__who && o.isGroup) b = o; });
    if (b && b.visible) { const bones = {}; b.traverse((o) => { if (o.isBone && /^(foot_[lr]|pelvis|hand_[lr]|head)$/.test(o.name)) { const v = o.getWorldPosition(o.position.clone()); bones[o.name] = [v.x, v.y, v.z]; } if (o.isMesh && /^arm (hammer|tongs)$/.test(o.name)) { const v = o.getWorldPosition(o.position.clone()); bones[o.name.split(' ')[1]] = [v.x, v.y, v.z]; } }); window.__s.push({ t: now, x: b.position.x, y: b.position.y, z: b.position.z, yaw: b.rotation.y, bones, hud: '' }); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const start = Date.now(); let n = 0;
const hudLine = () => page.evaluate(() => (document.body.innerText.match(/Brannoc:[^\n]*/) || [''])[0]);
const huds = [];
while (Date.now() - start < SECS * 1000) {
  const h = await hudLine(); huds.push([((Date.now() - start) / 1000).toFixed(0), h]);
  // a shot from the hero's own view, then from 3 m behind-right of Brannoc
  const looked = await page.evaluate(() => {
    const g = window.game; let b = null; g.view.scene.traverse((o) => { if (o.name === window.__who && o.isGroup) b = o; });
    if (!b) return false;
    const yaw = b.rotation.y + Number(window.__side ?? 0.7), P = b.position, cx = P.x + Math.sin(yaw) * Number(window.__dist ?? 2.6), cz = P.z + Math.cos(yaw) * Number(window.__dist ?? 2.6), cy = P.y + Number(window.__h ?? 1.6);
    g.player.flying = true;
    const tx = P.x - cx, tz = P.z - cz, ty = P.y + 0.9 - cy, pitch = Math.atan2(ty, Math.hypot(tx, tz)) * 180 / Math.PI;
    for (const sgn of [1, -1]) for (const off of [0, 180]) { const yd = sgn * Math.atan2(tx, tz) * 180 / Math.PI + off; g.player.goTo([cx, cy, cz], [yd, pitch]); g.player.update(0.0001); const d = g.view.camera.getWorldDirection(g.view.camera.position.clone()); if ((d.x * tx + d.z * tz) / Math.hypot(tx, tz) > 0.9) return true; }
    return false;
  });
  if (looked && (Date.now() - start) / 1000 >= Number(process.env.SHOTFROM ?? 0)) await page.screenshot({ path: join(out, `follow-${String(n * 10).padStart(3, '0')}s.png`) });
  const ok = await page.evaluate(() => {
    const g = window.game; let b = null; g.view.scene.traverse((o) => { if (o.name === window.__who && o.isGroup) b = o; });
    if (!b) return false;
    // move the hero (on foot) along behind him so the town keeps him awake
    const p = b.getWorldPosition(b.position.clone());
    return [p.x, p.y, p.z];
  });
  n++;
  await page.waitForTimeout(Math.max(0, start + n * Number(process.env.EVERY ?? 10000) - Date.now()));
}
const data = await page.evaluate(() => ({ s: window.__s, f: window.__f }));
const f = data.f.slice(60).sort((a, b) => a - b);
console.log('frame ms (no vsync) median', f[f.length >> 1].toFixed(1), 'p95', f[Math.floor(f.length * 0.95)].toFixed(1), 'p99', f[Math.floor(f.length * 0.99)].toFixed(1), 'max', f[f.length - 1].toFixed(1), 'n', f.length);
console.log('hud', JSON.stringify(huds));
writeFileSync(join(out, 'follow-data.json'), JSON.stringify(data));
console.log(logs.slice(0, 20).join('\n'));
await browser.close(); await server.close(); process.exit(0);





