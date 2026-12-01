// Chrome trace while following Brannoc at the anvil. node trace.mjs <out.json> <query> <startDelayS> <secs>
import { writeFileSync } from 'node:fs';
const { launch } = await import('file:///C:/Projekte/Adventron/tools/shot/launch.mjs');
const [out, query, delay, secs] = [process.argv[2], process.argv[3], Number(process.argv[4] ?? 3), Number(process.argv[5] ?? 60)];
const { server, base, browser } = await launch({ headed: false, args: ['--use-angle=d3d11', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
await page.goto(base + query);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000 });
await page.addStyleTag({ content: '#loading{display:none!important}' });
// a camera 2.6 m from Brannoc, kept on him every 0.5 s
await page.evaluate(() => {
  const g = window.game;
  const find = () => { let b = null; g.view.scene.traverse((o) => { if ((o.name === 'brannoc' || o.name === 'bodies:smith') && o.isGroup) b = o; }); return b; };
  window.__follow = () => {
    const b = find(); if (!b) return;
    const yaw = b.rotation.y + 0.7, P = b.position, cx = P.x + Math.sin(yaw) * 2.6, cz = P.z + Math.cos(yaw) * 2.6, cy = P.y + 1.6;
    g.player.flying = true;
    const tx = P.x - cx, tz = P.z - cz, ty = P.y + 0.9 - cy, pitch = Math.atan2(ty, Math.hypot(tx, tz)) * 180 / Math.PI;
    for (const sgn of [1, -1]) for (const off of [0, 180]) { const yd = sgn * Math.atan2(tx, tz) * 180 / Math.PI + off; g.player.goTo([cx, cy, cz], [yd, pitch]); g.player.update(0.0001); const d = g.view.camera.getWorldDirection(g.view.camera.position.clone()); if ((d.x * tx + d.z * tz) / Math.hypot(tx, tz) > 0.9) return; }
  };
  window.__frames = []; let last = performance.now();
  const tick = (now) => { window.__frames.push([now, now - last]); last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
await page.waitForTimeout(delay * 1000);
const cats = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'v8', 'v8.execute', 'disabled-by-default-v8.cpu_profiler', 'blink.user_timing', 'gpu', 'gpu.service', 'disabled-by-default-gpu.service', 'gpu.decoder', 'toplevel', 'cc', 'viz', 'renderer.scheduler', 'blink', 'disabled-by-default-v8.gc'];
await browser.startTracing(page, { path: out, categories: cats, screenshots: false });
const t0 = await page.evaluate(() => performance.now());
const until = Date.now() + secs * 1000;
while (Date.now() < until) { await page.evaluate(() => window.__follow()); await page.waitForTimeout(500); }
await browser.stopTracing();
const frames = await page.evaluate((t0) => window.__frames.filter((f) => f[0] >= t0), t0);
writeFileSync(out.replace(/\.json$/, '-frames.json'), JSON.stringify({ t0, frames }));
const d = frames.map((f) => f[1]).sort((a, b) => a - b);
console.log(`frames ${d.length}, median ${d[d.length >> 1].toFixed(1)} ms, p95 ${d[Math.floor(d.length * 0.95)].toFixed(1)}, max ${d.at(-1).toFixed(1)}, over 50 ms: ${d.filter((x) => x > 50).length}`);
await browser.close(); await server.close(); process.exit(0);
