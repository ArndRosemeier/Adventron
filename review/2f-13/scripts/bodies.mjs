// Visual check of ?bodies pages. node bodies.mjs <mode a|b|c> <outdir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const { launch } = await import('file:///C:/Projekte/Adventron/tools/shot/launch.mjs');

const mode = process.argv[2], out = process.argv[3];
mkdirSync(out, { recursive: true });
const { server, base, browser } = await launch({ headed: !process.env.HEADLESS, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || /bodies|people/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const url = { a: '?bodies&fly&title=0&seed=adventron', b: '?bodies=wenna&fly&title=0&seed=adventron', c: '?gl&hud&seed=adventron&title=0' }[mode];
const t0 = Date.now();
await page.goto(base + url);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000 });
const tReady = Date.now() - t0;
await page.addStyleTag({ content: '#loading{display:none!important}' });
const gpu = await page.evaluate(() => { try { const c = document.createElement('canvas').getContext('webgl2'); const e = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(e.UNMASKED_RENDERER_WEBGL); } catch (e) { return String(e); } });

// In-page sampler: finds the body groups, records per frame root pos/yaw, foot bones and ground under them.
await page.evaluate(() => {
  const g = window.game;
  const scene = g.view.scene ?? g.view.stage?.scene;
  window.__scene = scene;
  window.__samples = [];
  window.__frames = [];
  let last = performance.now();
  const findBodies = () => {
    const res = [];
    scene.traverse((o) => { if (o.isGroup && (o.name === 'bodies:smith' || /^(person|resident|brannoc|wenna)/i.test(o.name) || (o.name && o.children.some((c) => c.isSkinnedMesh || c.children?.some?.((d) => d.isSkinnedMesh))))) res.push(o); });
    return res;
  };
  window.__findBodies = findBodies;
  const tick = (now) => {
    window.__frames.push(now - last); last = now;
    const bodies = findBodies().filter((b) => b.visible);
    for (const b of bodies) {
      const bones = {};
      b.traverse((o) => { if (o.isBone && /^(foot_[lr]|hand_[lr]|head|pelvis|root|spine_0[1-5]|neck_01|thigh_[lr]|calf_[lr]|upperarm_[lr]|lowerarm_[lr]|clavicle_[lr])$/i.test(o.name)) { const v = o.getWorldPosition(o.position.clone()); bones[o.name] = [v.x, v.y, v.z]; } if (o.isMesh && /^arm (hammer|tongs)$/.test(o.name) && o.parent) { const v = o.getWorldPosition(o.position.clone()); const key = o.name.split(' ')[1]; bones[key] = [v.x, v.y, v.z]; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const g = o.geometry.boundingBox, cs = []; for (const x of [g.min.x, g.max.x]) for (const y of [g.min.y, g.max.y]) for (const z of [g.min.z, g.max.z]) { const p = o.position.clone().set(x, y, z).applyMatrix4(o.matrixWorld); cs.push([p.x, p.y, p.z]); } bones[key + 'Box'] = cs; } });
      window.__samples.push({ t: now, name: b.name, x: b.position.x, y: b.position.y, z: b.position.z, yaw: b.rotation.y, bones });
    }
    if (window.__samples.length > 40000) window.__samples.splice(0, 20000);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const probe = () => page.evaluate(() => window.__findBodies().map((b) => ({ name: b.name, vis: b.visible, x: +b.position.x.toFixed(2), y: +b.position.y.toFixed(2), z: +b.position.z.toFixed(2) })));
let loadedAt = null;
const deadline = Date.now() + 180000;
while (Date.now() < deadline) {
  const bs = await probe();
  if (mode === 'c' ? true : bs.some((b) => b.vis)) { loadedAt = Date.now() - t0; break; }
  await page.waitForTimeout(1000);
}
const report = { mode, url, gpu, tReady, loadedAt, bodiesFound: await probe() };
console.log(JSON.stringify(report));

const shot = async (name) => page.screenshot({ path: join(out, name), timeout: 60000 });
if (mode === 'a' || mode === 'b') {
  const secs = Number(process.env.SECS ?? (mode === 'a' ? 60 : 30));
  const start = Date.now();
  let n = 0, lastMove = true, bursts = 0;
  let nextShot = start;
  while (Date.now() - start < secs * 1000) {
    if (Date.now() >= nextShot) { await shot(`${mode === 'a' ? 'brannoc' : 'wenna'}-${String(n * 5).padStart(2, '0')}s.png`); n++; nextShot = start + n * 5000; }
    // detect stopping: root speed over last 300 ms
    const sp = await page.evaluate(() => { const s = window.__samples.filter((x) => x.name === 'bodies:smith'); if (s.length < 10) return null; const a = s[s.length - 10], b = s[s.length - 1]; return Math.hypot(b.x - a.x, b.z - a.z) / ((b.t - a.t) / 1000); });
    const moving = sp !== null && sp > 0.15;
    if (lastMove && !moving && sp !== null && bursts < 6) {
      bursts++;
      for (let k = 0; k < 6; k++) { await shot(`${mode === 'a' ? 'brannoc' : 'wenna'}-stop${bursts}-${k}.png`); await page.waitForTimeout(150); }
    }
    lastMove = moving;
    await page.waitForTimeout(100);
  }
} else {
  await shot('game-start.png');
}
const data = await page.evaluate(() => ({ samples: window.__samples, frames: window.__frames }));
writeFileSync(join(out, `${mode}-data.json`), JSON.stringify({ report, logs, ...data }));
console.log(`logs (${logs.length}):\n${logs.slice(0, 60).join('\n')}`);
if (mode !== 'c') { await browser.close(); await server.close(); process.exit(0); }
// mode c: keep going interactively via REPL file
globalThis.page = page;
writeFileSync(join(out, 'c-ready'), '1');





