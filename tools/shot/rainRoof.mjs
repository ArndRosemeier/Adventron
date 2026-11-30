/**
 * No rain under a roof (show, don't tell): `node tools/shot/rainRoof.mjs [out dir]` after `npm run build` and `npm run
 * packs`, SHOT_GPU=1 on a machine with a GPU (too slow for SwiftShader). In hard rain the hero stands in the street
 * before the start town's open smithy, looking in through its door, then inside it looking out: rain falls in the
 * street, none in the room. Checks: the shelter map has the smithy's roof over the room and the sky over the street,
 * no page errors. JPEGs into `<out dir>` (default `shots/rainRoof/`) to look at. A slow check (docs/CHECKS.md).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/rainRoof';
mkdirSync(dir, { recursive: true });

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
await page.goto(`${base}?title=0&hud&weather=storm&hour=13${process.env.SHOT_GPU ? '' : '&gl'}`);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
await page.addStyleTag({ content: '#loading{display:none!important}' });

let failed = false;
const fail = (line) => { failed = true; console.log(`FAIL ${line}`); };
const shoot = async (name) => { const file = join(dir, `${name}.jpg`); await page.screenshot({ path: file, type: 'jpeg', quality: 88 }); console.log(file); };
/** Stand `v` m from the smithy's middle along its depth (negative: towards the street), facing `into` the house or out. */
const stand = (v, into, zoom, pitch) => page.evaluate(([v, into, zoom, pitch]) => {
  const g = window.game, b = g.terrain.town('town:start').plan.buildings.find((x) => x.kind === 'smithy');
  const x = b.cx + v * b.vx, z = b.cz + v * b.vz, out = b.door[2];
  g.player.teleport(x, undefined, z, into ? out + Math.PI : out);
  const c = g.player.heroCam;
  c.yaw = g.player.walker.yaw; c.pitch = pitch; c.zoom = zoom;
  return { hv: b.hv, roof: g.terrain.roofOver(b.cx, b.cz), street: g.terrain.roofOver(b.cx - (b.hv + 4) * b.vx, b.cz - (b.hv + 4) * b.vz), floor: b.floorY };
}, [v, into, zoom, pitch]);

const s = await stand(-12, true, 6, -0.12);
console.log('smithy', JSON.stringify(s));
if (!(s.roof > s.floor + 2)) fail(`no roof over the smithy's room (${s.roof})`);
if (s.street !== -Infinity && s.street !== null) fail(`a roof over the street before the smithy (${s.street})`);
await page.waitForTimeout(6000);
await shoot('1-street-looking-in');
await stand(-s.hv - 3, true, 3.5, -0.05);
await page.waitForTimeout(3000);
await shoot('2-at-the-door-looking-in');
await stand(0, false, 2.5, 0);
await page.waitForTimeout(3000);
await shoot('3-inside-looking-out');
const rain = await page.evaluate(() => window.game.wx.summary);
console.log(rain);

for (const e of errors) fail(`page error: ${e}`);
await browser.close();
await server.close();
console.log(failed ? 'rainRoof: FAILED' : 'rainRoof: ok');
process.exit(failed ? 1 : 0);
