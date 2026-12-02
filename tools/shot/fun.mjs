/**
 * A player's first quarter hour, played for fun rather than for faults: `node tools/shot/fun.mjs [out dir]` after
 * `npm run packs` and `npm run build`, SHOT_GPU=1 on a machine with a graphics card (muted by launch.mjs). A new game
 * from the title; listens at the start; asks the nearest people about trouble and help; reads the journal; walks to
 * where someone is held (as a player told of it would), fights the takers with the keys a player has (Tab, 1, the
 * belt), frees the one held, walks them home and waits for their house to come by. It logs what was said, what it
 * cost, how long each part took and what came of it, and shoots each moment: `<out>/log.txt`, `<out>/summary.json`,
 * JPEGs. A slow check (docs/CHECKS.md): about 12 minutes. Reading the world's state to steer stands in for a player's
 * eyes; the summary says whether the game had told the player what the script then used.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const D = process.argv[2] ?? 'shots/fun';
const QUERY = process.env.FUN_QUERY ?? '';
mkdirSync(D, { recursive: true });
writeFileSync(join(D, 'log.txt'), '');
const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1);
const log = (...a) => { const s = `[${T()}] ${a.join(' ')}`; console.log(s); appendFileSync(join(D, 'log.txt'), s + '\n'); };
const sum = { phases: {}, said: [], told: { heldNamed: false, heldPlace: false }, fight: { kills: 0, fell: 0, hpLow: 999 }, errors: [] };
const phase = (name) => { sum.phases[name] = +T(); log('== PHASE', name); };

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => { sum.errors.push(e.message); log('PAGEERROR', e.message); });
page.on('console', (m) => { if (m.type() === 'error') log('ERROR', m.text().slice(0, 300)); });

let n = 0;
const wait = (ms) => page.waitForTimeout(ms);
const key = (c) => page.keyboard.press(c);
const hold = async (c, ms) => { await page.keyboard.down(c); await wait(ms); await page.keyboard.up(c); };
const st = () => page.evaluate(() => {
  const g = window.game, w = g?.player?.walker, c = g?.character; if (!w) return {};
  return { x: +w.pos.x.toFixed(1), z: +w.pos.z.toFixed(1), hour: +g.view.sky.hour.toFixed(2), hp: Math.round(c.health), max: c.maxHealth, xp: c.xp, lvl: c.level, coins: c.coins };
}).catch(() => ({}));
const shot = async (name) => { const f = `${String(++n).padStart(3, '0')}-${name}.jpg`; await page.screenshot({ path: join(D, f), type: 'jpeg', quality: 78 }); log('SHOT', f, JSON.stringify(await st())); };
const ui = () => page.evaluate(() => {
  const all = (q) => [...document.querySelectorAll(q)];
  return { chat: all('.chat .log:not(.fights) p').map((p) => p.textContent).slice(-30), fights: all('.chat .log.fights p').map((p) => p.textContent).slice(-30), choices: all('.chat .choices button').map((b) => b.textContent) };
}).catch(() => ({ chat: [], fights: [], choices: [] }));

// Everything said, as it comes.
let lastChat = [], lastFights = [];
const fresh = (prev, now) => { let k = 0; for (let i = Math.min(prev.length, now.length); i > 0; i--) if (prev.slice(-i).join('|') === now.slice(0, i).join('|')) { k = i; break; } return now.slice(k); };
let heldName = null;
const listen = setInterval(async () => {
  const u = await ui();
  for (const l of fresh(lastChat, u.chat)) {
    log('CHAT', l); sum.said.push([+T(), l]);
    if (heldName && l.includes(heldName) && !/^You:/.test(l)) sum.told.heldNamed = true;
  }
  for (const l of fresh(lastFights, u.fights)) log('FIGHTLOG', l);
  lastChat = u.chat; lastFights = u.fights;
}, 500);

const near = (k = 12) => page.evaluate((k) => { const g = window.game, w = g.player.walker.pos, out = []; for (const [id, s] of g.people.shown) { const b = s.body?.place; if (!b || !s.place?.visible) continue; out.push({ id, d: +Math.hypot(b.x - w.x, b.z - w.z).toFixed(1), x: +b.x.toFixed(1), z: +b.z.toFixed(1) }); } return out.sort((a, b) => a.d - b.d).slice(0, k); }, k).catch(() => []);

/** Steers with real keys towards x,z, as a player would. */
const go = async (x, z, close = 2, secs = 30) => {
  const end = Date.now() + secs * 1000; let w = false, lastD = 1e9, stuck = 0, side = 0, res = 'timeout';
  const stop = async () => { if (w) await page.keyboard.up('KeyW'); w = false; };
  while (Date.now() < end) {
    const p = await page.evaluate(() => { const w = window.game.player.walker; return [w.pos.x, w.pos.z, w.yaw]; });
    const dx = x - p[0], dz = z - p[1], d = Math.hypot(dx, dz);
    if (d < close) { res = 'there'; break; }
    let a = Math.atan2(-dx, -dz) - p[2]; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) > 0.9) await stop();
    if (Math.abs(a) > 0.15) await hold(a > 0 ? 'KeyA' : 'KeyD', Math.min(400, Math.abs(a) * 250));
    if (!w && Math.abs(a) < 0.9) { await page.keyboard.down('KeyW'); w = true; }
    await wait(120);
    if (w) { stuck = lastD - d < 0.08 ? stuck + 1 : 0; lastD = d; }
    if (stuck > 8) { await stop(); await hold('KeyS', 500); await page.keyboard.down('KeyW'); await hold(side++ % 2 ? 'KeyQ' : 'KeyE', 1200); await page.keyboard.up('KeyW'); stuck = 0; lastD = 1e9; }
  }
  await stop(); return res;
};
/** A* over open ground (stands in for a player's eyes) to a point up to ~150 m off. */
const route = (x, z) => page.evaluate(([x, z]) => {
  const g = window.game, w = g.player.walker.pos, t = g.terrain, sx = Math.round(w.x), sz = Math.round(w.z), gx = Math.round(x), gz = Math.round(z);
  const memo = new Map(), K = (a, b) => `${a},${b}`;
  const bad = (a, b) => { const k = K(a, b); let v = memo.get(k); if (v === undefined) { v = !!g.people.blocked(a, b, 0.45) || (g.sea.waterAt(a, b) ?? -1e9) > t.height(a, b) + 0.6; memo.set(k, v); } return v; };
  const open = [[0, sx, sz]], from = new Map(), cost = new Map([[K(sx, sz), 0]]); let best = [1e9, sx, sz], it = 0;
  const push = (e) => { open.push(e); let i = open.length - 1; while (i) { const p = (i - 1) >> 1; if (open[p][0] <= open[i][0]) break; [open[p], open[i]] = [open[i], open[p]]; i = p; } };
  const pop = () => { const r = open[0], l = open.pop(); if (open.length) { open[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1][0] < open[c][0]) c++; if (open[i][0] <= open[c][0]) break; [open[c], open[i]] = [open[i], open[c]]; i = c; } } return r; };
  while (open.length && it++ < 150000) {
    const [, a, b] = pop(), h = Math.hypot(a - gx, b - gz); if (h < best[0]) best = [h, a, b]; if (h < 0.5) break;
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const na = a + da, nb = b + db; if (bad(na, nb) || (da && db && (bad(a + da, b) || bad(a, b + db)))) continue;
      const c = cost.get(K(a, b)) + Math.hypot(da, db), k = K(na, nb); if (c < (cost.get(k) ?? 1e9)) { cost.set(k, c); from.set(k, [a, b]); push([c + 1.2 * Math.hypot(na - gx, nb - gz), na, nb]); }
    }
  }
  const path = []; let c = [best[1], best[2]]; while (c) { path.unshift(c); c = from.get(K(c[0], c[1])); }
  return { left: best[0], path: path.filter((_, i) => i % 5 === 0 || i === path.length - 1) };
}, [x, z]);
/** Walks to x,z in legs of up to 120 m, shooting every `every` s; stops early when `until` says so. */
const trip = async (x, z, name, secs = 240, every = 20, until = null) => {
  const end = Date.now() + secs * 1000; let next = Date.now() + every * 1000;
  for (let leg = 0; leg < 30 && Date.now() < end; leg++) {
    const p = await st(), d = Math.hypot(x - p.x, z - p.z);
    if (d < 2) break;
    const f = Math.min(1, 120 / d), r = await route(p.x + (x - p.x) * f, p.z + (z - p.z) * f);
    for (const q of r.path) {
      if (Date.now() > end) break;
      if (Date.now() > next) { await shot(`to-${name}`); next = Date.now() + every * 1000; }
      if (until && await until()) { log('TRIP', name, 'stopped:', 'something came up'); return 'stopped'; }
      await go(q[0], q[1], 1.6, 8);
    }
  }
  const p = await st(); log('TRIP', name, 'left', Math.hypot(x - p.x, z - p.z).toFixed(1), 'm'); return 'done';
};
/** Talks to someone near with T, picks options by their words (regexes), logs what came back. */
const talkTo = async (wanted, label, who = null) => {
  if (who) { const p = (await near(30)).find((q) => q.id === who); if (p && p.d > 2.2) await go(p.x, p.z, 1.8, 15); }
  await key('KeyT'); await wait(1600);
  let u = await ui(); log('TALK', label, 'with', await page.evaluate(() => window.game.voices?.talkingWith ?? '?'), 'choices', JSON.stringify(u.choices));
  if (!u.choices.length) { await shot(`${label}-nothing`); return false; }
  await shot(`${label}-open`);
  for (const re of wanted) {
    u = await ui(); const i = u.choices.findIndex((c) => re.test(c)); if (i < 0) { log('NO CHOICE like', re); continue; }
    log('PICK', u.choices[i]); await key(`Digit${(i + 1) % 10}`); await wait(3200); await shot(`${label}-reply`);
  }
  if ((await ui()).choices.length) { const c = (await ui()).choices; await key(`Digit${c.length % 10}`); await wait(1200); }
  return true;
};

// ---------------------------------------------------------------- the play
phase('title');
await page.goto(`${base}${QUERY ? `?${QUERY}` : ''}`);
await page.waitForSelector('.t-gate', { timeout: 60000 }); await key('Space');
await page.waitForSelector('.t-menu .t-btn:nth-child(2)', { timeout: 60000 }); await wait(6000);
await shot('menu');
await page.click('.t-menu .t-btn:nth-child(2)');
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000, polling: 200 });
phase('playing'); await wait(2500); await shot('first-look');

const world = await page.evaluate(() => {
  const s = window.game.peopleNear.societyNow, w = window.game.player.walker.pos;
  const held = s ? s.holding.map((h) => ({ who: h.who, name: s.residents.get(h.who).def.name, x: h.x, z: h.z, d: Math.hypot(h.x - w.x, h.z - w.z), by: s.captive(h.who)?.by })) : [];
  return { town: s?.town?.id ?? null, held };
});
log('WORLD', JSON.stringify(world));
heldName = world.held[0]?.name?.split(' ')[0] ?? null;

// 1. Stand at the start a while: does anyone come, does anything draw the eye?
for (let i = 0; i < 3; i++) { await wait(10000); await shot('standing'); }
const addressed = sum.said.filter(([, l]) => /^\w+: /.test(l) && !/^You:/.test(l)).length;
log('STOOD 30 s; lines heard', addressed);

// 2. Ask about: the three nearest people, trouble and help.
phase('asking');
const asked = new Set();
for (let k = 0; k < 3; k++) {
  const p = (await near(20)).find((q) => !asked.has(q.id) && q.d < 40); if (!p) break; asked.add(p.id);
  await go(p.x, p.z, 2, 15);
  await talkTo([/trouble/i, /help/i, /lost/i], `ask${k + 1}`);
}
await key('KeyJ'); await wait(1200); await shot('journal');
const journal = await page.evaluate(() => [...document.querySelectorAll('h3,h4,p')].filter((e) => e.offsetParent && e.closest('[class*=window], [class*=book]')).map((e) => e.textContent).join(' | ').slice(0, 2000)).catch(() => '');
log('JOURNAL', JSON.stringify(journal)); await key('KeyJ'); await wait(500);
await key('KeyM'); await wait(1200); await shot('map'); await key('KeyM'); await wait(500);
sum.told.heldPlace = sum.said.some(([, l]) => heldName && l.includes(heldName) && /(north|south|east|west|camp|wood|hill|held|taken)/i.test(l));

// 3. To the one held, if any.
const h = world.held.sort((a, b) => a.d - b.d)[0];
if (h) {
  phase('to-camp'); log('GOING to', h.name, 'held by', h.by, 'at', h.d.toFixed(0), 'm');
  const foesUp = () => page.evaluate(() => window.game.camps.encounters.some((e) => e.delve.den.fighting.length > 0)).catch(() => false);
  await trip(h.x, h.z, 'camp', 300, 20, foesUp);
  // 4. The fight: Tab, 1, keep at it, step in when the target is off.
  phase('fight'); const fightEnd = Date.now() + 180000; let next = 0, fellBefore = false;
  while (Date.now() < fightEnd) {
    const s = await page.evaluate(() => {
      const g = window.game, e = g.camps.encounters.find((e) => e.delve.den.creatures.some((c) => c.state !== 'dead' && Math.hypot(c.x + e.creatures.group.position.x - g.player.walker.pos.x, c.z + e.creatures.group.position.z - g.player.walker.pos.z) < 40));
      if (!e) return { foes: 0 };
      const O = e.creatures.group.position, f = e.delve.fight, t = f.target, alive = e.delve.den.creatures.filter((c) => c.state !== 'dead');
      return { foes: alive.length, fighting: e.delve.den.fighting.length, attacking: f.attacking, alive: e.delve.hero.alive, t: t && t.state !== 'dead' ? { x: O.x + t.x, z: O.z + t.z } : null };
    });
    const p = await st(); sum.fight.hpLow = Math.min(sum.fight.hpLow, p.hp ?? 999);
    if (s.alive === false && !fellBefore) { fellBefore = true; sum.fight.fell++; log('FELL'); await shot('fallen'); await wait(8000); await shot('after-fall'); break; }
    if (!s.foes) { log('NO FOES LEFT near'); break; }
    if (Date.now() > next) { await shot('fight'); next = Date.now() + 6000; }
    if (!s.t) { await key('Tab'); await wait(250); continue; }
    if (!s.attacking) { await key('Digit1'); await wait(150); }
    const d = Math.hypot(s.t.x - p.x, s.t.z - p.z);
    if (d > 2.2) await go(s.t.x, s.t.z, 1.8, 2); else { await key(`Digit${2 + (Math.floor(Date.now() / 3000) % 3)}`); await wait(400); }
  }
  phase('after-fight'); await shot('after-fight');
  // 5. Free them.
  const back = await st();
  if (back.hp > 0) {
    await trip(h.x, h.z, 'held', 60, 15);
    await talkTo([/come with me/i], 'free');
    const free = await page.evaluate((who) => !window.game.peopleNear.societyNow?.captive(who), h.who);
    log('FREED', free); sum.freed = free;
    if (free) {
      phase('home'); const town = await page.evaluate(() => window.game.peopleNear.societyNow.town.plan.centre);
      await trip(town[0], town[1], 'home', 200, 25);
      for (let i = 0; i < 6; i++) { await wait(10000); await shot('in-town'); }
    }
  }
}
phase('end'); const end = await st(); log('END', JSON.stringify(end)); sum.end = end;
clearInterval(listen);
writeFileSync(join(D, 'summary.json'), JSON.stringify(sum, null, 1));
await browser.close(); await server.close();
process.exit(0);
