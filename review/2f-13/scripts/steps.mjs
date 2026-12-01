// Shots of house steps: the smithy and the nearest other buildings of the start town. node steps.mjs <out> [count]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const { launch } = await import('file:///C:/Projekte/Adventron/tools/shot/launch.mjs');
const out = process.argv[2], COUNT = Number(process.argv[3] ?? 6);
mkdirSync(out, { recursive: true });
const { server, base, browser } = await launch({ headed: false, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(base + '?gl&hud&seed=adventron&title=0&hour=11&weather=fair&fly');
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000 });
await page.addStyleTag({ content: '#loading{display:none!important}' });
await page.evaluate((ids) => { globalThis.__ids = ids; }, (process.env.IDS ?? '').split(',').filter(Boolean).map(Number));
const list = await page.evaluate((COUNT) => {
  const g = window.game;
  const town = g.terrain.town(g.setting.inhabitants[0].home.town);
  const bs = (town.plan ?? town).buildings;
  const want = (globalThis.__ids ?? []);
  let pick = bs.filter((b) => want.includes(b.id));
  // harbour inns anywhere: every town's inns with a quay flag or near water
  const all = [];
  for (const tt of g.terrain.towns) { try { for (const b of (tt.plan ?? tt).buildings) all.push({ b, town: tt.decision?.id }); } catch (e) {} }
  window.__allKinds = [...new Set(all.map((x) => x.b.kind + '/' + x.b.trade))].join(',');
  const inns = all.filter((x) => x.b.doorLanding > 0).sort((p, q) => (/inn/.test(q.b.kind + q.b.trade) ? 1 : 0) - (/inn/.test(p.b.kind + p.b.trade) ? 1 : 0)); window.__landings = all.filter((x) => x.b.doorLanding > 0).map((x) => x.b.kind + '/' + x.b.trade + '#' + x.b.id + '@' + x.town).join(',');
  pick = pick.concat(inns.slice(0, 2).map((x) => x.b));
  return pick.map((b) => ({ keys: Object.keys(b).join(','), id: b.id, kind: b.kind, trade: b.trade, cx: b.cx, cz: b.cz, vx: b.vx, vz: b.vz, hv: b.hv, hu: b.hu, angle: b.angle, doorLanding: b.doorLanding, floorY: b.floorY, groundY: b.groundY, doorGroundY: b.doorGroundY }));
}, COUNT);
console.log('landings:', await page.evaluate(() => window.__landings));
const STEP_RISE = 0.18, STEP_TREAD = 0.3;
for (const b of list) {
  const rise = b.floorY - (b.doorGroundY ?? b.groundY), risers = rise > 0.3 ? Math.ceil(rise / STEP_RISE) : 0;
  b.rise = +rise.toFixed(3); b.risers = risers; b.riserH = risers ? +(rise / risers).toFixed(3) : 0; b.flight = +(STEP_TREAD * Math.max(0, risers - 1)).toFixed(2);
}
console.log(JSON.stringify(list.map(({ id, kind, trade, rise, risers, riserH, flight, floorY, doorGroundY, groundY }) => ({ id, kind, trade, rise, risers, riserH, flight, floorY: +floorY.toFixed(2), doorGroundY: doorGroundY && +doorGroundY.toFixed(2), groundY: groundY && +groundY.toFixed(2) }))));
let i = 0;
for (const b of list) {
  const v = Math.hypot(b.vx, b.vz) || 1, nx = b.vx / v, nz = b.vz / v; // into the plot from the street
  const doorX = b.cx - nx * b.hv, doorZ = b.cz - nz * b.hv; // the door's middle at the front wall
  const ux = -nz, uz = nx; // along the front
  for (const [name, side, dist, h] of [['front', 0, 4.0 + (b.doorLanding ?? 0), 1.6], ['side', 1, 3.2 + (b.doorLanding ?? 0), 1.0], ['low', -1, 2.6 + (b.doorLanding ?? 0), 0.5]]) {
    const cx = doorX - nx * dist + ux * side * 2.2, cz = doorZ - nz * dist + uz * side * 2.2;
    const groundY = b.doorGroundY ?? b.groundY;
    const cy = groundY + h;
    const tx = doorX - nx * (b.flight / 2) - cx, tz = doorZ - nz * (b.flight / 2) - cz, ty = groundY + (b.rise / 2) - cy;
    const ok = await page.evaluate(([cx, cy, cz, tx, ty, tz]) => {
      const g = window.game; g.player.flying = true;
      const pitch = Math.atan2(ty, Math.hypot(tx, tz)) * 180 / Math.PI;
      for (const sgn of [1, -1]) for (const off of [0, 180]) { const yd = sgn * Math.atan2(tx, tz) * 180 / Math.PI + off; g.player.goTo([cx, cy, cz], [yd, pitch]); g.player.update(0.0001); const d = g.view.camera.getWorldDirection(g.view.camera.position.clone()); if ((d.x * tx + d.z * tz) / Math.hypot(tx, tz) > 0.9) return true; }
      return false;
    }, [cx, cy, cz, tx, ty, tz]);
    await page.waitForTimeout(2500);
    if (ok) await page.screenshot({ path: join(out, `steps-${String(i).padStart(2, '0')}-${b.kind}${b.trade ? '-' + b.trade : ''}-${b.id}-${name}.png`) });
  }
  i++;
}
writeFileSync(join(out, 'steps.json'), JSON.stringify(list, null, 1));
console.log(logs.slice(0, 10).join('\n'));
await browser.close(); await server.close(); process.exit(0);


