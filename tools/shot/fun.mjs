/**
 * A player's first quarter hour, played for fun rather than for faults: `node tools/shot/fun.mjs [out dir]` after
 * `npm run packs` and `npm run build`, SHOT_GPU=1 on a machine with a graphics card (muted by launch.mjs). A new game
 * from the title; listens at the start; asks the people near about trouble, who was taken and help; reads the journal
 * and the map; then goes, round by round, to the camps the journal marks (one said to be few first, else the nearest),
 * fights there with the keys a player has (Tab, 1, the belt, the flask when low; a foe that runs is let go), searches
 * the fallen and frees anyone held there. It logs what was said, what it cost, how long each part took and what came
 * of it, and shoots each moment: `<out>/log.txt`, `<out>/summary.json`, JPEGs. A slow check (docs/CHECKS.md): about
 * 15 minutes. Where to go comes only from what the game told (the journal's marks); the way there (a route over open
 * ground) stands in for a player's eyes.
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
const sum = { phases: {}, said: [], told: { heldNamed: false, heldPlace: false }, fight: { fell: 0, hpLow: 999 }, errors: [] };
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
/** A* over open ground (stands in for a player's eyes: round houses, rocks and trunks, no step up a face) to a point up to ~150 m off. */
const route = (x, z) => page.evaluate(([x, z]) => {
  const g = window.game, w = g.player.walker.pos, t = g.terrain, sx = Math.round(w.x), sz = Math.round(w.z), gx = Math.round(x), gz = Math.round(z);
  const memo = new Map(), K = (a, b) => `${a},${b}`;
  const bad = (a, b) => { const k = K(a, b); let v = memo.get(k); if (v === undefined) { v = !!g.people.blocked(a, b, 0.4) || !!g.rocks?.blocks?.(a, b, 0.4, t.height(a, b)) || !!g.trunks?.blocks?.(a, b, 0.4) || !!g.campSites?.standsIn?.(a, b, 0.4) || (g.sea.waterAt(a, b) ?? -1e9) > t.height(a, b) + 0.6; memo.set(k, v); } return v; };
  const open = [[0, sx, sz]], from = new Map(), cost = new Map([[K(sx, sz), 0]]); let best = [1e9, sx, sz], it = 0;
  const push = (e) => { open.push(e); let i = open.length - 1; while (i) { const p = (i - 1) >> 1; if (open[p][0] <= open[i][0]) break; [open[p], open[i]] = [open[i], open[p]]; i = p; } };
  const pop = () => { const r = open[0], l = open.pop(); if (open.length) { open[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1][0] < open[c][0]) c++; if (open[i][0] <= open[c][0]) break; [open[c], open[i]] = [open[i], open[c]]; i = c; } } return r; };
  while (open.length && it++ < 150000) {
    const [, a, b] = pop(), h = Math.hypot(a - gx, b - gz); if (h < best[0]) best = [h, a, b]; if (h < 0.5) break;
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const na = a + da, nb = b + db; if (bad(na, nb) || (da && db && (bad(a + da, b) || bad(a, b + db)))) continue;
      // (No step down a drop: a player sees a cliff edge.)
      if (Math.abs(t.height(a, b) - t.height(na, nb)) > 1.0) continue;
      const c = cost.get(K(a, b)) + Math.hypot(da, db), k = K(na, nb); if (c < (cost.get(k) ?? 1e9)) { cost.set(k, c); from.set(k, [a, b]); push([c + 1.2 * Math.hypot(na - gx, nb - gz), na, nb]); }
    }
  }
  const path = []; let c = [best[1], best[2]]; while (c) { path.unshift(c); c = from.get(K(c[0], c[1])); }
  return { left: best[0], path };
}, [x, z]);
/** Walks to x,z in legs of up to 120 m, shooting every `every` s; stops early when `until` says so. */
const trip = async (x, z, name, secs = 240, every = 20, until = null) => {
  const end = Date.now() + secs * 1000; let next = Date.now() + every * 1000, lastHp = (await st()).hp, stuckAt = null, stuckN = 0;
  for (let leg = 0; leg < 30 && Date.now() < end; leg++) {
    const p = await st(), d = Math.hypot(x - p.x, z - p.z);
    // Blocked again and again from the same spot: step off a few metres a different way each time, then route afresh.
    if (stuckAt && Math.hypot(p.x - stuckAt.x, p.z - stuckAt.z) < 3) {
      if (++stuckN >= 2) {
        // Inside a house (woken in one, gone in): out of its door first, as a player would; else a few metres a different way.
        const door = await page.evaluate(([x, z]) => { let best = null, bd = 25; for (const t of window.game.terrain.towns) for (const b of t.plan?.buildings ?? []) { if (!b.door) continue; const d = Math.hypot(b.cx - x, b.cz - z); if (d < bd && Math.hypot(b.door[0] - x, b.door[1] - z) < 30) { bd = d; best = { x: b.door[0], z: b.door[1], cx: b.cx, cz: b.cz }; } } return best; }, [p.x, p.z]).catch(() => null);
        if (door && stuckN % 2 === 0) {
          const ox = door.x - door.cx, oz = door.z - door.cz, ol = Math.hypot(ox, oz) || 1;
          log('TRIP', name, 'stuck at', p.x.toFixed(0), p.z.toFixed(0), '- out by the door', door.x.toFixed(0), door.z.toFixed(0));
          await go(door.x - (ox / ol) * 1.5, door.z - (oz / ol) * 1.5, 0.8, 10); await go(door.x + (ox / ol) * 4, door.z + (oz / ol) * 4, 1, 6);
        } else { const a = stuckN * 2.1; log('TRIP', name, 'stuck at', p.x.toFixed(0), p.z.toFixed(0), '- stepping off'); await go(p.x + Math.cos(a) * 8, p.z + Math.sin(a) * 8, 1.5, 6); }
      }
      // Still there at the fifth: what stands about, once per trip (. open, o too narrow for the route's 0.6 m, # blocked at 0.35 m, ^ a step over 1.3 m, @ hero).
      if (stuckN === 5) log('STUCK MAP\n' + await page.evaluate(() => { const g = window.game, w = g.player.walker.pos, t = g.terrain, out = [w.x.toFixed(2) + ' ' + w.y.toFixed(2) + ' ' + w.z.toFixed(2) + ' ' + g.player.walker.mode]; const bad = (a, b, r) => !!g.people.blocked(a, b, r) || !!g.rocks?.blocks?.(a, b, r, t.height(a, b)) || !!g.trunks?.blocks?.(a, b, r) || !!g.campSites?.standsIn?.(a, b, r); for (let j = -24; j <= 24; j++) { let s = ''; for (let i = -24; i <= 24; i++) { const a = w.x + i * 0.5, b = w.z + j * 0.5; s += !i && !j ? '@' : bad(a, b, 0.35) ? '#' : bad(a, b, 0.6) ? 'o' : Math.max(...[[0.5, 0], [0, 0.5]].map(([x, z]) => Math.abs(t.height(a + x, b + z) - t.height(a, b)))) > 0.65 ? '^' : '.'; } out.push(s); } return out.join('\n'); }).catch((e) => String(e)));
    } else stuckN = 0;
    stuckAt = { x: p.x, z: p.z };
    if (d < 2) break;
    const f = Math.min(1, 120 / d), r = await route(p.x + (x - p.x) * f, p.z + (z - p.z) * f);
    for (const q of r.path) {
      if (Date.now() > end) break;
      if (Date.now() > next) { await shot(`to-${name}`); next = Date.now() + every * 1000; }
      const hp = (await st()).hp; if (until && hp < lastHp && await until()) { log('TRIP', name, 'stopped: struck'); return 'stopped'; } if (hp < lastHp - 5) log('TRIP', name, 'hurt by', lastHp - hp, 'with no foe up'); lastHp = hp;
      if (until && await until()) { log('TRIP', name, 'stopped:', 'something came up'); return 'stopped'; }
      if ((await st()).hp <= 0) { sum.fight.fell++; log('FELL on the way'); await wait(9000); await shot(`${name}-came-to`); return 'fell'; }
      if (await go(q[0], q[1], 1.2, 8) !== 'there') { log('TRIP leg blocked; routing again'); break; }
    }
    const along = await page.evaluate(() => { const g = window.game, s = g.peopleNear.societyNow, w = g.player.walker.pos; return (s?.followers ?? []).map((id) => { const a = g.peopleNear.drawnAt(id) ?? g.peopleNear.standing(id); return `${id}:${a ? Math.hypot(a.x - w.x, a.z - w.z).toFixed(0) + 'm' : 'unseen'}`; }); }).catch(() => []);
    if (along.length) log('TRIP', name, 'leg', leg, 'with', along.join(' '));
    if (along.length) log('ALONGBODY', JSON.stringify(await page.evaluate(() => window.game.companions?.report?.map((r) => ({ id: r.id, state: r.state, at: r.at && { x: Math.round(r.at.x), z: Math.round(r.at.z) }, told: r.told, hero: r.hero })) ?? null).catch(() => null)));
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
  // Leave the talk: Farewell is always on 0, however many choices there are.
  if ((await ui()).choices.length) { await key('Digit0'); await wait(1200); }
  return true;
};

// ---------------------------------------------------------------- the play
/** The fight where the hero stands: Tab, 1, the belt now and then, the flask (6) when low; a foe that runs is let go. */
const fight = async (secs, label) => {
  const end = Date.now() + secs * 1000; let next = 0, lastT = null, away = 0, calm = Date.now(), hit = { id: null, hp: 0, at: Date.now() }, clear = 0;
  while (Date.now() < end) {
    const s = await page.evaluate(() => {
      const g = window.game, w = g.player.walker.pos;
      const e = g.camps.encounters.find((e) => e.delve.den.creatures.some((c) => !['dead', 'down', 'flee', 'meek', 'beg'].includes(c.state) && Math.hypot(c.x + e.creatures.group.position.x - w.x, c.z + e.creatures.group.position.z - w.z) < 30));
      if (!e) return { foes: 0 };
      const O = e.creatures.group.position, f = e.delve.fight, t = f.target, alive = e.delve.den.creatures.filter((c) => !['dead', 'down', 'flee', 'meek', 'beg'].includes(c.state));
      return { foes: alive.length, fighting: e.delve.den.fighting.length, attacking: f.attacking, alive: e.delve.hero.alive, t: t && t.state !== 'dead' ? { id: t.id, x: O.x + t.x, z: O.z + t.z, act: t.state, hp: t.health } : null, nearest: alive.map((c) => ({ x: O.x + c.x, z: O.z + c.z })).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0] ?? null };
    }).catch(() => ({ foes: 0 }));
    const p = await st(); sum.fight.hpLow = Math.min(sum.fight.hpLow, p.hp ?? 999);
    if (s.alive === false) { sum.fight.fell++; log('FELL'); await shot(`${label}-fallen`); await page.waitForFunction(() => window.game.character.health > 0, null, { timeout: 60000 }).catch(() => {}); await wait(1000); await shot(`${label}-came-to-1s`); await wait(2000); await shot(`${label}-came-to-3s`); return 'fell'; }
    // None standing near for 3 s together (one that ran may turn and come back at the hero): won.
    if (!s.foes) { clear ||= Date.now(); if (Date.now() - clear > 3000) { log('NO FOES LEFT near'); return 'won'; } await wait(250); continue; }
    clear = 0;
    if (Date.now() > next) { await shot(label); next = Date.now() + 7000; log('BESIDE', JSON.stringify(await page.evaluate(() => window.game.companions?.report ?? null).catch(() => null))); }
    if (p.hp < p.max * 0.45 && !sum.fight.drank?.[Math.floor(Date.now() / 8000)]) { (sum.fight.drank ??= {})[Math.floor(Date.now() / 8000)] = 1; log('DRINK at', p.hp); await key('Digit6'); await wait(300); }
    if (s.fighting) calm = Date.now(); else if (Date.now() - calm > 20000) { log('NOBODY FIGHTING for 20 s;', s.foes, 'still standing'); return 'quiet'; }
    if (!s.t) { await key('Tab'); await wait(300); if (s.nearest && !s.fighting) await go(s.nearest.x, s.nearest.z, 4, 3); continue; }
    if (!s.attacking) { await key('Digit1'); await wait(150); }
    const d = Math.hypot(s.t.x - p.x, s.t.z - p.z);
    // No blow landing for 5 s on the one fought: why (attacking? how far? what are they doing?).
    if (hit.id !== s.t.id || s.t.hp < hit.hp) hit = { id: s.t.id, hp: s.t.hp, at: Date.now() };
    else if (Date.now() - hit.at > 5000) { log('NO BLOW 5 s on', s.t.id, 'attacking', s.attacking, 'd', d.toFixed(1), 'act', s.t.act, 'hp', s.t.hp); hit.at = Date.now(); await key('Tab'); await wait(300); continue; }
    if (lastT?.id === s.t.id && d > lastT.d + 0.3 && d > 4) away++; else away = 0;
    lastT = { id: s.t.id, d };
    if (away > 4 || (s.t.act === 'flee' && Math.hypot(s.t.x - p.x, s.t.z - p.z) > 6)) { log('target runs; let go'); await key('Tab'); away = 0; await wait(300); continue; }
    if (d > 2.2) await go(s.t.x, s.t.z, 1.8, 2); else { await key(`Digit${2 + (Math.floor(Date.now() / 2500) % 4)}`); await wait(350); }
  }
  return 'timeout';
};
/** What the journal holds now: the marks, and the words heard. */
const journalNow = () => page.evaluate(() => ({ places: window.game.journal.places, heard: window.game.journal.entries.filter((e) => e.kind === 'heard').map((e) => `${e.who}: ${e.text}`) }));
const FEW = /(few|handful|not many|aren't many|could manage|send them packing|you'd do|you'd manage|scrawny|see them off)/i;
/** What was said of the camp `m` (its kind's word): the sentence that names it and the one after, in the line that does. */
const saidOf = (heard, m) => { const w = m.label.split(' ')[0].toLowerCase(); for (const l of heard) { const ss = l.split(/(?<=[.!?])\s+/); const i = ss.findIndex((x) => x.toLowerCase().includes(w) && /there are|out in|camp/i.test(x)); if (i >= 0) return ss.slice(i, i + 2).join(' '); } return ''; };

phase('title');
await page.goto(`${base}${QUERY ? `?${QUERY}` : ''}`);
await page.waitForSelector('.t-gate', { timeout: 60000 }); await key('Space');
await page.waitForSelector('.t-menu .t-btn:nth-child(2)', { timeout: 60000 }); await wait(6000);
await page.click('.t-menu .t-btn:nth-child(2)');
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: 240000, polling: 200 });
phase('playing'); await wait(2500); await shot('first-look');
const world = await page.evaluate(() => {
  const s = window.game.peopleNear.societyNow, w = window.game.player.walker.pos;
  const held = s ? s.holding.map((h) => ({ who: h.who, name: s.residents.get(h.who).def.name, x: h.x, z: h.z, d: Math.hypot(h.x - w.x, h.z - w.z), by: s.captive(h.who)?.by })) : [];
  return { held: held.sort((a, b) => a.d - b.d) };
});
log('WORLD', JSON.stringify(world));
heldName = world.held[0]?.name?.split(' ')[0] ?? null;
for (let i = 0; i < 2; i++) { await wait(10000); await shot('standing'); }

// Ask about: up to five people near, trouble, who was taken, help.
phase('asking');
const asked = new Set();
for (let k = 0, tries = 0; k < 5 && tries < 9; tries++) {
  const p = (await near(20)).find((q) => !asked.has(q.id) && q.d < 45); if (!p) break; asked.add(p.id);
  await go(p.x, p.z, 2, 15);
  if (await talkTo([/trouble/i, /taken/i, /help/i, /along/i], `ask${k + 1}`, p.id)) k++;
  if ((await journalNow()).places.length >= 2 && k >= 3) break;
}
await key('KeyJ'); await wait(1200); await shot('journal'); await key('KeyJ'); await wait(500);
await key('KeyM'); await wait(1500); await shot('map'); await key('KeyM'); await wait(500);
let J = await journalNow(); log('JOURNAL', JSON.stringify(J));
sum.told.places = J.places; sum.told.heldNamed = J.heard.some((l) => heldName && l.includes(heldName));

// Where to go, as a player who read the journal would choose: one said to be few, else the nearest told of.
const pickCamp = async (exclude) => {
  J = await journalNow(); const p = await st();
  const by = (m) => Math.hypot(m.x - p.x, m.z - p.z);
  const said = (m) => saidOf(J.heard, m);
  // FUN_CAMP=<word>: only the camps whose label has it (a check of one fight, e.g. 'Bandits').
  const only = process.env.FUN_CAMP?.toLowerCase();
  const left = J.places.filter((m) => !exclude.has(`${Math.round(m.x)},${Math.round(m.z)}`) && (!only || m.label.toLowerCase().includes(only)));
  return left.sort((a, b) => (FEW.test(said(b)) ? 1 : 0) - (FEW.test(said(a)) ? 1 : 0) || by(a) - by(b))[0] ?? null;
};
/** Before a camp said to be too many for one: find whom the town named to go along (else anyone near who would) and ask. */
const findCompany = async () => {
  J = await journalNow();
  const named = [...new Set(J.heard.flatMap((l) => [...l.matchAll(/(?:^|[.!?] )(?:Take |Ask |M-maybe )?([A-Z][a-z]+)(?: might go with you|[.!] \1 likes|[.!] \1's always| to go with you|[.!]$| would go with you)/g)].map((m) => m[1])))];
  // "Ask Ida. Ida's house, likely.": only in a line that warns of a camp's size (said of one taken, it is who knows, not who would come).
  for (const l of J.heard) if (/there are|out in/i.test(l)) for (const m of l.matchAll(/\b(?:Ask|Take) ([A-Z][a-z]+)\b/g)) if (!named.includes(m[1])) named.push(m[1]);
  const NOT_NAMES = new Set(['There', 'Here', 'That', 'They', 'Look', 'Well', 'Aye', 'Yes', 'No', 'Oh', 'Ah', 'Mind', 'Careful', 'Go', 'Easy', 'Hush']);
  named.splice(0, named.length, ...named.filter((n) => !NOT_NAMES.has(n)));
  log('COMPANY named', JSON.stringify(named));
  const who = await page.evaluate((names) => {
    const s = window.game.peopleNear.societyNow; if (!s) return [];
    const ids = [...s.residents.values()].filter((r) => names.includes(r.def.name.split(' ')[0])).map((r) => r.def.id);
    const more = [...s.residents.keys()].filter((id) => !ids.includes(id) && s.mayAskAlong(id, s.time));
    return [...ids, ...more].slice(0, 4);
  }, named).catch(() => []);
  for (const id of who) {
    let at = await page.evaluate((id) => window.game.peopleNear.drawnAt(id) ?? window.game.peopleNear.standing(id), id).catch(() => null);
    // Out of sight (indoors): to their own door, as one told "at their house" would go, and whoever is met there.
    if (!at) {
      const door = await page.evaluate((id) => { const s = window.game.peopleNear.societyNow, r = s?.residents.get(id); if (!r) return null; const p = s.placeOf(s.homePlace(r)), w = s.whereabouts(id); return { x: p.x, z: p.z, hidden: p.hidden, now: w.activity, nx: w.x, nz: w.z }; }, id).catch(() => null);
      log('COMPANY', id, 'out of sight; to their door', JSON.stringify(door)); if (!door) continue;
      await trip(door.x, door.z, 'company-door', 120, 20); for (let i = 0; i < 6 && !(await near(10)).some((q) => q.id === id && q.d < 12); i++) await wait(3000);
      const there = await near(10); log('COMPANY at the door of', id, 'met', JSON.stringify(there.filter((q) => q.d < 12)));
      await shot(`door-${id.replace(/\W/g, '')}`);
      if (!there.some((q) => q.id === id && q.d < 12)) { log('COMPANY', id, 'not to be found at their door'); continue; }
      at = { x: door.x, z: door.z };
    }
    log('COMPANY going to ask', id); await trip(at.x, at.z, 'company', 120, 20);
    const p = (await near(10)).find((q) => q.id === id);
    if (p) await go(p.x, p.z, 1.8, 10);
    await talkTo([/along/i], `along-${id.replace(/\W/g, '')}`, id);
    const f = await page.evaluate(() => window.game.peopleNear.societyNow?.followers ?? []).catch(() => []);
    log('FOLLOWERS', JSON.stringify(f)); if (f.length) return;
  }
  // FUN_FOLLOWER=1: nobody came, and the check is of a fight with company: the first of those who might come along says yes
  // (their own answer is seeded by when they are asked: asked again a moment later until it is yes), and catches up.
  if (process.env.FUN_FOLLOWER) {
    const got = await page.evaluate(() => {
      const s = window.game.peopleNear.societyNow; if (!s) return null;
      for (const id of [...s.residents.keys()].filter((id) => s.mayAskAlong(id, s.time))) for (let k = 0; k < 60; k++) if (s.askAlong(id, s.time + k * 0.02)) return id;
      return null;
    }).catch(() => null);
    log('COMPANY set at the hero\'s side', got); await wait(8000);
  }
};
// Company sought in town, before setting out, if any camp told of is not said to be few.
{ J = await journalNow(); if (J.places.some((m) => !FEW.test(saidOf(J.heard, m)))) await findCompany(); }
const done = new Set();
const foesUp = () => page.evaluate(() => window.game.camps.encounters.some((e) => e.delve.den.fighting.length > 0)).catch(() => false);
for (let round = 0, retries = 0; round < 5; round++) {
  const m = await pickCamp(done); if (!m) { log('NOWHERE told of to go'); break; }
  done.add(`${Math.round(m.x)},${Math.round(m.z)}`);
  { const p = await st(); if (p.hp < p.max * 0.85) { log('RESTING at', p.hp); await key('KeyX'); for (let i = 0; i < 40 && (await st()).hp < (await st()).max * 0.95; i++) await wait(2000); await key('KeyX'); log('RESTED to', (await st()).hp); } }
  phase(`to-${round}`); log('GOING with', JSON.stringify(await page.evaluate(() => window.game.peopleNear.societyNow?.followers ?? []).catch(() => [])), 'to', m.label, 'at', JSON.stringify(m), 'from', JSON.stringify(await st()));
  // Struck on the way, far from the camp: that fight is its own (foes left over from another camp, one roaming), and the way goes on after it.
  const short = async () => { const p = await st(); return Math.hypot(p.x - m.x, p.z - m.z); };
  let wayFights = 0, fellOnWay = false;
  for (let leg2 = 0; leg2 < 2; leg2++) {
    if (await trip(m.x, m.z, `camp${round}`, 300, 20, foesUp) === 'stopped') {
      if (await short() <= 60) break;
      const x0 = (await st()).xp, how = await fight(90, `way${round}`);
      log('FIGHT ON THE WAY', round, how, 'xp', x0, '->', (await st()).xp, 'camp', (await short()).toFixed(0), 'm on');
      if (how === 'fell') { fellOnWay = true; break; }
      if (++wayFights < 4) leg2--; continue;
    }
    if (await short() < 40) break;
  }
  // Not got there (a way not found, fallen on it): not counted as a fight; tried again later, once.
  { const d = await short(); if (fellOnWay || d > 60) { log('NOT THERE:', m.label, d.toFixed(0), 'm short'); if (retries++ < 1) done.delete(`${Math.round(m.x)},${Math.round(m.z)}`); continue; } }
  phase(`fight-${round}`); const before = await st();
  const how = await fight(150, `fight${round}`);
  // Those out with the hero in it: the combat log's lines that name them (followers' first names).
  log('ALLIES', JSON.stringify(await page.evaluate(() => {
    const s = window.game.peopleNear.societyNow, names = (s?.followers ?? []).map((id) => s.residents.get(id)?.def.name).filter(Boolean);
    const lines = [...document.querySelectorAll('.log.fights p')].map((p) => p.textContent ?? '');
    return { with: names, beside: window.game.companions?.report ?? null, lines: lines.filter((l) => /knocked down|falls to [A-Z]/.test(l) || names.some((n) => l.includes(n))).slice(-14) };
  }).catch(() => null)));
  const after = await st(); log('FIGHT', round, how, 'xp', before.xp, '->', after.xp, 'coins', before.coins, '->', after.coins, 'hp', after.hp, '/', after.max, 'lvl', after.lvl);
  sum.fight[`r${round}`] = { how, xp: after.xp - before.xp, lvl: after.lvl };
  if (how === 'fell' || how === 'timeout') continue;
  // Fallen after all (carried off and nursed far away): nothing to search here.
  { const p = await st(); if (how === 'won' && Math.hypot(p.x - m.x, p.z - m.z) > 150 && p.hp < p.max * 0.5) { sum.fight.fell++; log('FELL after the fight; came to at', JSON.stringify(p)); await shot(`fight${round}-came-to`); sum.fight[`r${round}`].how = 'fell'; continue; } }
  // Search the fallen (G) a few times, as one would.
  // To each of the fallen near, and search it (G), as one would.
  await wait(8000); // (One who came along may still be finishing a runner.)
  const bodies = await page.evaluate(() => { const g = window.game, w = g.player.walker.pos, out = []; for (const e of g.camps.encounters) { const O = e.creatures.group.position; for (const c of e.delve.den.creatures) if (c.state === 'dead' && Math.hypot(O.x + c.x - w.x, O.z + c.z - w.z) < 60) out.push({ x: O.x + c.x, z: O.z + c.z }); } return out; });
  log('BODIES', bodies.length);
  for (const b of bodies) {
    await go(b.x, b.z, 1.2, 20);
    // What G would search here: the leading camp, and the nearest thing to search it finds within reach.
    log('SEARCH AT', JSON.stringify(await page.evaluate(([x, z]) => { const g = window.game, w = g.player.walker.pos, es = g.camps.encounters; const i = es.findIndex((e) => e.leading), e = es[i]; if (!e) return { leading: -1 }; const O = e.creatures.group.position, near = e.delve.within({ x: w.x - O.x, y: w.y - O.y, z: w.z - O.z }); return { leading: i, of: es.length, d: +Math.hypot(w.x - x, w.z - z).toFixed(2), within: near ? near.name : null, coins: g.character.coins }; }, [b.x, b.z]).catch((e) => String(e))));
    for (let i = 0; i < 2; i++) { await key('KeyG'); await wait(1500); }
  }
  await shot(`searched${round}`); log('AFTER SEARCH', JSON.stringify(await st()));
  // One held here? Free them.
  // Everyone held here, one after another.
  const hs = await page.evaluate(([x, z]) => { const pn = window.game.peopleNear; return pn.held.map((h) => ({ ...h, name: h.who })).filter((h) => Math.hypot(h.x - x, h.z - z) < 60); }, [m.x, m.z]);
  for (const h of hs) {
  log('HELD here', JSON.stringify(h));
  {
    if (await trip(h.x, h.z, 'held', 40, 15, foesUp) === 'stopped' && await fight(90, `fight${round}c`) === 'fell') break;
    for (let tryNo = 0; tryNo < 3 && (await st()).hp > 0; tryNo++) {
      await talkTo([/come with me/i], 'free', h.who);
      if (!(await page.evaluate((who) => window.game.peopleNear.held.some((x) => x.who === who), h.who))) break;
      log('NOT YET: fighting what is still about'); if (await fight(90, `fight${round}b`) === 'fell') break; if (await trip(h.x, h.z, 'held', 40, 15, foesUp) === 'stopped' && await fight(90, `fight${round}c`) === 'fell') break;
    }
    const free = await page.evaluate((who) => !window.game.peopleNear.held.some((x) => x.who === who), h.who);
    log('FREED', h.name, free); (sum.freed ??= {})[h.who] = free;
    if (free) { await wait(20000); await shot('going-home'); }
  }
  }
}
// Back to town, as one would, to see those freed home and hear from their house (thanks, what they give).
const freedIds = Object.entries(sum.freed ?? {}).filter(([, v]) => v).map(([k]) => k);
if (freedIds.length && (await st()).hp > 0) {
  phase('home');
  // The nearest first; each only once home (they walk, the hero runs): the hero waits till they are.
  for (const id of freedIds) {
    for (let i = 0; i < 60 && await page.evaluate((id) => window.game.peopleNear.all.some((t) => t.residents?.societyNow?.homewardNow?.some((x) => x.who === id)), id).catch(() => false); i++) { if (i === 0) log('HOME', id, 'still on the way home: waiting'); await wait(10000); }
    // (At night they are abed: come back by day, as one would; the check only notes it.)
    { const hr = (await st()).hour; if (hr >= 22 || hr < 6) { log('HOME', id, 'skipped: night', hr); continue; } }
    // Their own door (they walk home slower than the hero: wait there for them).
    const at = await page.evaluate((id) => { const pn = window.game.peopleNear; for (const t of pn.all) { const s = t.residents?.societyNow; const r = s?.residents.get(id); if (r) return s.placeOf(s.homePlace(r)); } return null; }, id).catch((e) => ({ err: String(e) }));
    log('HOME to', id, 'door', JSON.stringify(at)); if (!at || at.err) continue;
    const before = await st();
    // Beside the door, not in it: 3.5 m out from it and 2.5 m to the side, so that those of the house can come and go.
    const by = await page.evaluate(([x, z]) => { let best = null, bd = 25; for (const t of window.game.terrain.towns) for (const b of t.plan?.buildings ?? []) { if (!b.door) continue; const d = Math.min(Math.hypot(b.door[0] - x, b.door[1] - z), Math.hypot(b.cx - x, b.cz - z)); if (d < bd) { bd = d; const ox = b.door[0] - b.cx, oz = b.door[1] - b.cz, l = Math.hypot(ox, oz) || 1; best = { x: b.door[0] + (ox * 3.5 - oz * 2.5) / l, z: b.door[1] + (oz * 3.5 + ox * 2.5) / l }; } } return best; }, [at.x, at.z]).catch(() => null) ?? at;
    for (let k = 0; k < 4 && await trip(by.x, by.z, `home-${id.replace(/\W/g, '')}`, 300, 30, foesUp) === 'stopped'; k++) log('FIGHT ON THE WAY home', await fight(90, 'wayhome'));
    // Waiting by their door: someone of the house may come up to thank the hero of their own accord (a talk opens).
    let came = false;
    for (let i = 0; i < 90 && !came; i++) {
      const p = await page.evaluate((id) => window.game.peopleNear.drawnAt(id), id).catch(() => null), h = await st();
      if (p && Math.hypot(p.x - h.x, p.z - h.z) < 10 && i % 5 === 0) log('HOME', id, 'is here', Math.hypot(p.x - h.x, p.z - h.z).toFixed(1), 'm');
      came = h.coins > before.coins || !!(await page.evaluate(() => window.game.voices?.talkingWith).catch(() => null));
      if (!came) await wait(4000);
    }
    log('HOME came up of their own accord:', came, await page.evaluate(() => window.game.voices?.talkingWith ?? null).catch(() => null));
    await shot(`home-${id.replace(/\W/g, '')}`); await wait(3000); await shot(`home-${id.replace(/\W/g, '')}-thanks`);
    if (came) { await key('Digit0'); await wait(1000); } else await talkTo([/how are you/i], `thanks-${id.replace(/\W/g, '')}`, id);
    const after = await st(); log('THANKED', id, 'coins', before.coins, '->', after.coins); (sum.thanked ??= {})[id] = after.coins - before.coins;
  }
}
phase('end'); const end = await st(); log('END', JSON.stringify(end)); sum.end = end;
clearInterval(listen);
writeFileSync(join(D, 'summary.json'), JSON.stringify(sum, null, 1));
await browser.close(); await server.close();
process.exit(0);
