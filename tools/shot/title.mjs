/**
 * The title over time (a slow check, run after `npm run build`): `node tools/shot/title.mjs "?gl" shots/t`.
 * After a first key press (the title waits for one; GATE=1 shoots it first), screenshots at the page times in AT (ms,
 * comma separated, default 1000,2600,4300,9000); with TUNNEL='<ms>,...' it then presses New game (CONTINUE=1:
 * Continue) and shoots the loading tunnel that many ms after the press, then the game once it is in play.
 * SwiftShader like shot.mjs, or SHOT_GPU=1 on a machine with a graphics card.
 */
import { chromium } from 'playwright';
import { preview } from 'vite';
import { MUTE } from './launch.mjs';
const [query, prefix] = process.argv.slice(2);
const server = await preview({ root: process.cwd(), preview: { port: 5212, strictPort: false }, logLevel: 'silent' });
const base = server.resolvedUrls.local[0];
// SHOT_GPU=1: the machine's own graphics card (as in shot.mjs), else SwiftShader.
const gpu = !!process.env.SHOT_GPU;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  channel: gpu ? 'chromium' : undefined,
  args: gpu
    ? ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...MUTE]
    : ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--use-gl=angle', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...MUTE],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('[')) console.log(`[page ${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
const t0 = Date.now();
await page.goto(base + query);
// The title waits for a first press (sound needs one); GATE=1 shoots the gate first.
if (process.env.GATE) { await page.waitForSelector('.t-gate'); await page.screenshot({ path: `${prefix}-gate.png`, timeout: 600000 }); }
await page.waitForSelector('.t-gate');
await page.keyboard.press('Space');
for (const at of (process.env.AT ?? '1000,2600,4300,9000').split(',').map(Number)) {
  await page.waitForTimeout(Math.max(0, at - (Date.now() - t0)));
  await page.screenshot({ path: `${prefix}-${at}.png`, timeout: 600000 });
  console.log('shot', at);
}
if (process.env.TUNNEL) {
  await page.evaluate((cont) => document.querySelector(cont ? '.t-btn.primary:not([hidden])' : '.t-panel .t-btn:nth-child(2)').click(), !!process.env.CONTINUE);
  const pressed = Date.now();
  for (const at of process.env.TUNNEL.split(',').map(Number)) {
    await page.waitForTimeout(Math.max(0, at - (Date.now() - pressed)));
    await page.screenshot({ path: `${prefix}-tunnel-${at}.png`, timeout: 600000 });
    console.log('shot tunnel', at);
  }
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 600000 });
  console.log('ready', (Date.now() - pressed) / 1000, 's after the press');
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${prefix}-game.png`, timeout: 600000 });
}
await browser.close();
await server.close();
process.exit(0);
