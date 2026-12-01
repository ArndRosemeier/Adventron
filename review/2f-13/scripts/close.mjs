// Close-up: fly camera follows the body. node close.mjs <brannoc|wenna|game> <outdir> <secs>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const { launch } = await import('file:///C:/Projekte/Adventron/tools/shot/launch.mjs');
const who = process.argv[2], out = process.argv[3], secs = Number(process.argv[4] ?? 60);
mkdirSync(out, { recursive: true });
const { server, base, browser } = await launch({ headed: !process.env.HEADLESS, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const url = who === 'game' ? '?gl&hud&seed=adventron&title=0&fly' : `?bodies${who === 'wenna' ? '=wenna' : ''}&fly&title=0&seed=adventron`;
await page.goto(base + url + (process.env.EXTRAQ ?? ''));
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000 });
await page.addStyleTag({ content: '#loading{display:none!important}' });
// helpers in page
await page.evaluate(() => {
  const g = window.game;
  window.__bodies = () => { const r = []; g.view.scene.traverse((o) => { if (o.isGroup && o.visible && o.name && o.name !== 'hero' && o.children.some((c) => c.isSkinnedMesh || c.children?.some?.((d) => d.isSkinnedMesh))) r.push(o); }); return r; };
  window.__allBodies = () => { const r = []; g.view.scene.traverse((o) => { if (o.isGroup && o.name && o.children.some((c) => c.isSkinnedMesh || c.children?.some?.((d) => d.isSkinnedMesh))) r.push({ name: o.name, vis: o.visible, x: o.position.x, y: o.position.y, z: o.position.z, yaw: o.rotation.y }); }); return r; };
  window.__look = (b, dist, side, h) => {
    // camera at body + rotate(offset) ; look at body chest
    const yaw = b.rotation.y + side;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cx = b.position.x + fx * dist, cz = b.position.z + fz * dist, cy = b.position.y + h;
    g.player.flying = true;
    const tx = b.position.x - cx, tz = b.position.z - cz, ty = b.position.y + 0.9 - cy;
    const pitch = Math.atan2(ty, Math.hypot(tx, tz)) * 180 / Math.PI;
    for (const sgn of [1, -1]) for (const off of [0, 180]) {
      const yd = sgn * Math.atan2(tx, tz) * 180 / Math.PI + off;
      g.player.goTo([cx, cy, cz], [yd, pitch]);
      g.player.update(0.0001);
      const d = g.view.camera.getWorldDirection(g.view.camera.position.clone());
      if ((d.x * tx + d.z * tz) / Math.hypot(tx, tz) > 0.9) return [cx, cy, cz, yd, pitch];
    }
    return 'no look found';
  };
});
let bodyName = null;
const deadline = Date.now() + 180000;
while (Date.now() < deadline) {
  const all = await page.evaluate(() => window.__allBodies());
  const vis = all.filter((b) => b.vis);
  if (vis.length) { console.log(JSON.stringify(all)); break; }
  await page.waitForTimeout(1000);
}
const shot = (name) => page.screenshot({ path: join(out, name), timeout: 60000 });
const start = Date.now();
let n = 0;
// views: front-right three-quarter at 2.6 m, right side, and feet-level
const views = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : [[2.6, 0.6, 1.5], [2.4, Math.PI / 2, 1.2], [2.2, -0.7, 0.5]];
if (process.env.SKIP) await page.waitForTimeout(Number(process.env.SKIP) * 1000);
while (Date.now() - start < secs * 1000) {
  const t = ((Date.now() - start) / 1000).toFixed(process.env.STEP ? 1 : 0).padStart(process.env.STEP ? 4 : 2, '0');
  for (let v = 0; v < views.length; v++) {
    const r = (process.env.FIXED && n > 0) ? true : await page.evaluate(([v, who, at]) => { const bs = window.__bodies(); let b = who === 'game' ? bs[0] : bs.find((x) => x.name === 'bodies:smith'); if (!b) return null; if (at) { const real = b; b = { position: real.position.clone().set(at[0], real.position.y, at[1]), rotation: { y: at[2] } }; } return window.__look(b, ...v); }, [views[v], who, process.env.CAMAT ? JSON.parse(process.env.CAMAT) : null]);
    if (r) await shot(`${who}-close-${t}s-v${v}.png`);
  }
  n++;
  await page.waitForTimeout(Math.max(0, start + n * Number(process.env.STEP ?? 4000) - Date.now()));
}
writeFileSync(join(out, `${who}-close-logs.txt`), logs.join('\n'));
console.log(logs.join('\n'));
await browser.close(); await server.close(); process.exit(0);




