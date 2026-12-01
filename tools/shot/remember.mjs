/**
 * The town remembers (review P2): `node tools/shot/remember.mjs` after `npm run build` (and `npm run packs`),
 * SHOT_GPU=1 on the reference machine, muted. A new game in the start town: something happens before the people's
 * eyes, the game and its people are saved, the page is loaded again as Continue does, and then the people still know
 * it, their day goes on from where it stood, and the sky's clock from the hour it was left. A slow check
 * (docs/CHECKS.md); prints PASS or FAIL lines, exit 1 on a failure.
 */
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 180000);
const gl = process.env.SET_GL !== '0' ? '&gl' : '';
const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (/\[load\] people|\[save\]/.test(m.text())) console.log(`  page: ${m.text()}`); });
let failed = false;
const check = (ok, line) => { if (!ok) failed = true; console.log(`${ok ? 'PASS' : 'FAIL'} ${line}`); };
const ready = () => page.waitForFunction(() => window.__mwReady === true && !!window.game?.peopleNear?.societyNow, null, { timeout: TIMEOUT });

await page.goto(`${base}?title=0&hour=10&weather=fair${gl}`);
await ready();
await page.waitForTimeout(3000);
// Something happens before the eyes of someone in the street: a stranger they will remember.
const before = await page.evaluate(() => {
  const s = window.game.peopleNear.societyNow, t = s.now;
  const id = [...s.residents.keys()].find((k) => { const w = s.whereabouts(k, t); return !w.hidden && w.activity !== 'sleep'; });
  const w = s.whereabouts(id, t);
  const seen = s.happen({ id: 'check:remember', atoms: [{ predicate: 'stranger_at', args: { who: 'hero', place: 'check' } }], place: 'check' }, { x: w.x, y: w.y + 1.6, z: w.z, loud: 20 }, t);
  return { t, id, seen };
});
check(before.seen.length > 0, `${before.seen.length} saw it happen (${before.seen.slice(0, 4).join(', ')})`);
await page.waitForTimeout(3000);
const kept = await page.evaluate(async () => { window.game.saveNow(); return window.game.keepPeople(); });
check(kept === true, 'the people were written to this browser');
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('adventron.save') ?? 'null'));
check(typeof saved?.clock === 'number' && typeof saved?.game === 'string', `the save has its clock (${saved?.clock?.toFixed(1)}) and game (${saved?.game})`);

// Continue: the page restarts with the slot pending.
await page.evaluate(() => localStorage.setItem('adventron.load', '"save"'));
await page.goto(`${base}?title=0${gl}`);
await ready();
const after = await page.evaluate(([seen]) => {
  const g = window.game, s = g.peopleNear.societyNow;
  const holds = seen.filter((id) => s.community.minds.get(id)?.state.evidence.some((e) => e.origin.happening === 'check:remember'));
  return { now: s.now, clock: g.view.sky.day * 1440 + g.view.sky.hour * 60, happened: s.community.chronicle.byId.has('check:remember'), holds };
}, [before.seen]);
check(after.happened, 'the town\'s log still has what happened');
check(after.holds.length === before.seen.length, `${after.holds.length} of ${before.seen.length} who saw it still know it`);
check(after.now >= saved.clock - 1 && after.now < saved.clock + 30, `their day goes on from minute ${after.now.toFixed(1)} (saved at ${saved.clock.toFixed(1)})`);
check(Math.abs(after.clock - saved.clock) < 30, `the sky's clock goes on from minute ${after.clock.toFixed(1)}`);
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
