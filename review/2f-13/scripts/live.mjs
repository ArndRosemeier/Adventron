// Load the live GitHub Pages game on the GPU and collect console errors/warnings. node live.mjs <out.png>
import { createRequire } from 'node:module'; const { chromium } = createRequire('C:/Projekte/Adventron/package.json')('playwright');
const out = process.argv[2];
const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const logs = [], failed = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
page.on('requestfailed', (r) => failed.push(`${r.failure()?.errorText} ${r.url()}`));
page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
const t0 = Date.now();
await page.goto('https://arndrosemeier.github.io/Adventron/?title=0&seed=adventron&hud' + (process.env.HOUR ? '&hour=' + process.env.HOUR : ''));
let ready = false;
try { await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000 }); ready = true; } catch {}
const tReady = Date.now() - t0;
if (process.env.HOUR) {
  await page.evaluate(() => window.game.player.goTo([53.3, 8405.6]));
  await page.waitForTimeout(6000);
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => { const g = window.game; let b = null; g.view.scene.traverse((o) => { if (o.name === 'brannoc' && o.isGroup) b = o; }); if (!b) return; const yaw = b.rotation.y + 0.7, P = b.position, cx = P.x + Math.sin(yaw) * 2.6, cz = P.z + Math.cos(yaw) * 2.6, cy = P.y + 1.6; g.player.flying = true; const tx = P.x - cx, tz = P.z - cz, ty = P.y + 0.9 - cy, pitch = Math.atan2(ty, Math.hypot(tx, tz)) * 180 / Math.PI; for (const sgn of [1, -1]) for (const off of [0, 180]) { const yd = sgn * Math.atan2(tx, tz) * 180 / Math.PI + off; g.player.goTo([cx, cy, cz], [yd, pitch]); g.player.update(0.0001); const d = g.view.camera.getWorldDirection(g.view.camera.position.clone()); if ((d.x * tx + d.z * tz) / Math.hypot(tx, tz) > 0.9) return; } });
    await page.waitForTimeout(700);
    await page.screenshot({ path: out.replace('.png', `-${i}.png`) });
  }
  console.log(await page.evaluate(() => (document.body.innerText.match(/Brannoc:[^\n]*/) || [''])[0]));
} else { await page.waitForTimeout(8000); await page.screenshot({ path: out }); }
const forge = await page.evaluate(async () => { try { const r = await fetch('packs/forge/index.json'); return await r.text(); } catch (e) { return String(e); } });
console.log(JSON.stringify({ ready, tReady, forge: forge.slice(0, 200), backend: await page.evaluate(() => window.game?.view?.backend ?? null) }));
console.log(`console (${logs.length}):\n` + logs.slice(0, 20).join('\n'));
console.log(`failed requests (${failed.length}):\n` + failed.slice(0, 10).join('\n'));
await browser.close();

