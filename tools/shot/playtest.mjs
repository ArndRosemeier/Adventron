/**
 * An autonomous play-through for QA (`node tools/shot/playtest.mjs [out dir]` after `npm run packs` and `npm run
 * build`, SHOT_GPU=1 on a machine with a graphics card; muted). It plays a few scenes of the start town (the market
 * at noon, the inn in the evening, the smithy in the morning, the streets at dusk, a run out of town), shoots each
 * every few seconds and watches the people while it does: anyone drawn standing in something solid (a wall, a table),
 * anyone left behind where their day has them and not getting on (stuck), anyone whose body jumped, and every page
 * error and slow frame. JPEGs and `report.json` (with a short `report.txt`) into `<out dir>` (default
 * `shots/playtest/<date>-<commit>/`). A slow check (docs/CHECKS.md): a few minutes.
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 180000);
const git = (cmd) => { try { return execSync(`git ${cmd}`, { encoding: 'utf8' }).trim(); } catch { return ''; } };
const dir = process.argv[2] ?? join('shots/playtest', `${new Date().toISOString().slice(0, 10)}-${git('rev-parse --short HEAD') || 'nocommit'}`);
const only = process.argv[3] ? new RegExp(process.argv[3], 'i') : null;
mkdirSync(dir, { recursive: true });

/** Each scene: its query, how long it is watched (s), keys held for a while (code, from s, to s), shots every `every` s. */
const SCENES = [
  { name: 'market-noon', query: 'hour=12', secs: 30, every: 6, keys: [] },
  { name: 'inn-evening', query: 'room=inn&hour=19.5', secs: 45, every: 5, keys: [] },
  { name: 'inn-late', query: 'room=inn&hour=22', secs: 30, every: 6, keys: [] },
  { name: 'smithy-morning', query: 'room=smithy&hour=9', secs: 30, every: 6, keys: [] },
  { name: 'streets-dusk', query: 'hour=18.5', secs: 30, every: 6, keys: [['KeyW', 4, 9], ['KeyD', 12, 13], ['KeyW', 13, 20]] },
  { name: 'morning-run', query: 'hour=7', secs: 36, every: 4, keys: [['KeyW', 2, 30]] },
  // Round the town: runs, turns and runs on, into whatever is in the way (walls, stalls, fences).
  { name: 'round-town', query: 'hour=10', secs: 48, every: 6, keys: [['KeyW', 1, 46], ['KeyA', 8, 9], ['KeyD', 16, 17.5], ['KeyA', 26, 27], ['KeyD', 36, 37]] },
  { name: 'night-street', query: 'hour=23', secs: 24, every: 6, keys: [['KeyW', 2, 8]] },
];

const { server, base, browser } = await launch({});
const report = [];
for (const scene of SCENES.filter((s) => !only || only.test(s.name))) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [], warnings = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); else if (m.type() === 'warning') warnings.push(m.text()); });
  const t0 = Date.now();
  await page.goto(`${base}?title=0&weather=fair&${scene.query}`);
  const ready = await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT }).then(() => true, () => false);
  const loadMs = Date.now() - t0;
  await page.addStyleTag({ content: '#loading{display:none!important}' });
  // The watcher: every half second, each drawn body's place, its game place, whether it stands in something solid.
  await page.evaluate(() => {
    const P = window.game?.people, seen = new Map(), frames = [];
    window.__qa = { seen, frames, hero: [], heroInSolid: 0, overlaps: new Map() };
    let last = performance.now();
    const tick = () => { const n = performance.now(); frames.push(n - last); last = n; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    setInterval(() => {
      if (!P?.shown) return;
      const w = window.game.player?.walker?.pos;
      if (w) window.__qa.hero.push([+w.x.toFixed(2), +w.z.toFixed(2)]);
      if (w && P.blocked?.(w.x, w.z, 0.2)) window.__qa.heroInSolid++;
      // Two bodies standing in each other (both drawn, walking or not).
      const at = [...P.shown].filter(([, s]) => s.place?.visible && s.body?.place).map(([id, s]) => [id, s.body.place]);
      for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
        const [a, p] = at[i], [b, q] = at[j];
        if (Math.hypot(p.x - q.x, p.z - q.z) < 0.35 && Math.abs(p.y - q.y) < 1) { const k = a < b ? `${a} & ${b}` : `${b} & ${a}`; window.__qa.overlaps.set(k, (window.__qa.overlaps.get(k) ?? 0) + 1); }
      }
      for (const [id, s] of P.shown) {
        const b = s.body?.place, k = P.known?.get(id);
        if (!b || !s.place?.visible) continue;
        let r = seen.get(id);
        if (!r) seen.set(id, r = { id, samples: 0, inSolid: 0, lagging: 0, stuck: 0, maxLag: 0, jumps: 0, last: null, modes: {}, acts: {}, where: [] });
        r.samples++;
        if (s.body.actKey) r.acts[s.body.actKey.replace(/\/[-\d.]+,[-\d.]+$/, '')] = 1;
        r.modes[s.body.mode] = (r.modes[s.body.mode] ?? 0) + 1;
        const solid = s.body.mode === 'walk' && P.blocked ? P.blocked(b.x, b.z, 0.1) : false;
        if (solid) r.inSolid++;
        const lag = k ? Math.hypot(k.x - b.x, k.z - b.z) : 0;
        r.maxLag = Math.max(r.maxLag, lag);
        if (lag > 1.5) r.lagging++;
        if (r.last) {
          const moved = Math.hypot(b.x - r.last[0], b.z - r.last[1]);
          if (lag > 1.5 && moved < 0.05 && s.body.mode === 'walk') r.stuck++;
          if (moved > 3) r.jumps++;
        }
        r.last = [b.x, b.z];
        if (solid || lag > 1.5) r.where.push([+b.x.toFixed(2), +b.z.toFixed(2), +lag.toFixed(1), solid ? 'solid' : '']);
        if (r.where.length > 20) r.where.shift();
      }
    }, 500);
  });
  const hold = new Set();
  const shots = [];
  for (let t = 0; t <= scene.secs; t += 0.5) {
    for (const [code, from, to] of scene.keys) {
      if (t >= from && t < to && !hold.has(code)) { await page.keyboard.down(code); hold.add(code); }
      if (t >= to && hold.has(code)) { await page.keyboard.up(code); hold.delete(code); }
    }
    if (Math.abs(t % scene.every) < 1e-6) {
      const file = join(dir, `${scene.name}-${String(t).padStart(2, '0')}s.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 78, timeout: TIMEOUT }).catch((e) => errors.push(`screenshot: ${e.message}`));
      // Who is where in the picture (pixels), and what they are doing: to tell whose a pose is.
      const who = await page.evaluate(() => {
        const P = window.game?.people, cam = window.game?.player?.camera;
        if (!P?.shown || !cam) return [];
        cam.updateMatrixWorld();
        const m = cam.matrixWorldInverse.elements, pr = cam.projectionMatrix.elements, W = innerWidth, H = innerHeight, out = [];
        for (const [id, sh] of P.shown) {
          const b = sh.body?.place;
          if (!b || !sh.place?.visible) continue;
          const x = b.x, y = b.y + 1, z = b.z;
          const vx = m[0] * x + m[4] * y + m[8] * z + m[12], vy = m[1] * x + m[5] * y + m[9] * z + m[13], vz = m[2] * x + m[6] * y + m[10] * z + m[14];
          const cx = pr[0] * vx + pr[4] * vy + pr[8] * vz + pr[12], cy = pr[1] * vx + pr[5] * vy + pr[9] * vz + pr[13], cw = pr[3] * vx + pr[7] * vy + pr[11] * vz + pr[15];
          if (cw <= 0) continue;
          const sx = (cx / cw * 0.5 + 0.5) * W, sy = (1 - (cy / cw * 0.5 + 0.5)) * H;
          if (sx < -50 || sx > W + 50 || sy < -50 || sy > H + 50) continue;
          out.push({ id, px: [Math.round(sx), Math.round(sy)], m: +(-vz).toFixed(1), mode: sh.body.mode, act: sh.body.actKey || '', playing: sh.body.playing ?? '', ...(sh.body.holding || sh.body.holdingLeft ? { holding: [sh.body.holding ?? null, sh.body.holdingLeft ?? null] } : {}), ...(sh.body.stature ? (({ tall, lowered }) => ({ tall: +tall.toFixed(2), lowered: +lowered.toFixed(2) }))(sh.body.stature()) : {}) });
        }
        return out;
      }).catch(() => []);
      // The hero's feet against the ground under them (m): the walker's height, the ground's, and the lowest foot bone.
      const heroFeet = await page.evaluate(() => {
        const g = window.game, w = g?.player?.walker?.pos, o = g?.player?.hero?.object;
        if (!w || !o) return null;
        o.updateMatrixWorld(true);
        let foot = Infinity;
        o.traverse((b) => { if (b.isBone && /foot|ball|toe/i.test(b.name)) foot = Math.min(foot, b.matrixWorld.elements[13]); });
        const r = (v) => +v.toFixed(2);
        return { y: r(w.y), ground: r(g.terrain.height(w.x, w.z)), foot: Number.isFinite(foot) ? r(foot) : null, clip: g.player.hero.clip ?? '' };
      }).catch(() => null);
      // Each speech bubble on screen: whose (`speech-p:<id>`, `speech-hero`), its words and its box.
      // (With where Speech put its speaker, `at` and `ndc`, where the body is drawn, `where`, where the game has them,
      // `drawnAt`, and `at` projected here, `atPx`: to tell a wrong place from a wrong camera.)
      const bubbles = await page.evaluate(() => {
        const g = window.game, cam = g?.player?.camera;
        cam?.updateMatrixWorld();
        const px = (x, y, z) => {
          if (!cam) return null;
          const m = cam.matrixWorldInverse.elements, pr = cam.projectionMatrix.elements;
          const vx = m[0] * x + m[4] * y + m[8] * z + m[12], vy = m[1] * x + m[5] * y + m[9] * z + m[13], vz = m[2] * x + m[6] * y + m[10] * z + m[14];
          const cx = pr[0] * vx + pr[4] * vy + pr[8] * vz + pr[12], cy = pr[1] * vx + pr[5] * vy + pr[9] * vz + pr[13], cw = pr[3] * vx + pr[7] * vy + pr[11] * vz + pr[15];
          return cw <= 0 ? 'behind' : [Math.round((cx / cw * 0.5 + 0.5) * innerWidth), Math.round((1 - (cy / cw * 0.5 + 0.5)) * innerHeight)];
        };
        const r3 = (p) => p ? [p.x, p.y, p.z].map((v) => +v.toFixed(1)) : null;
        return [...document.querySelectorAll('[id^="speech-"]')].map((e) => {
          const r = e.getBoundingClientRect(), st = getComputedStyle(e);
          if (r.width < 1 || st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0) return null;
          const who = e.id.replace(/^speech-(p:)?/, ''), at = e.dataset.at?.split(',').map(Number) ?? null;
          let where = null, drawnAt = null;
          try { where = r3(g.people?.where?.(who)); } catch { /* none */ }
          try { drawnAt = r3(g.peopleNear?.drawnAt?.(who)); } catch { /* none */ }
          return { who, text: (e.textContent ?? '').trim().slice(0, 80), box: [r.x, r.y, r.width, r.height].map(Math.round), opacity: +(+st.opacity).toFixed(2), at, ndc: e.dataset.ndc ?? null, atPx: at ? px(at[0], at[1] + 1, at[2]) : null, where, drawnAt };
        }).filter(Boolean);
      }).catch((e) => [{ error: String(e?.message ?? e).slice(0, 200) }]);
      // How the picture is lit, measured: mean brightness and colour (0..255), the share near black and near white,
      // and red over green (a red cast reads above ~1.5). For dark or tinted rooms without looking at the picture.
      const light = await page.screenshot({ type: 'png', timeout: TIMEOUT }).then((png) => page.evaluate(async (b64) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const w = 320, h = Math.round((img.height / img.width) * w), c = new OffscreenCanvas(w, h).getContext('2d');
        c.drawImage(img, 0, 0, w, h);
        const d = c.getImageData(0, 0, w, h).data;
        let r = 0, g = 0, bl = 0, black = 0, white = 0;
        for (let i = 0; i < d.length; i += 4) {
          r += d[i]; g += d[i + 1]; bl += d[i + 2];
          const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
          if (y < 12) black++; else if (y > 245) white++;
        }
        const n = d.length / 4, R = r / n, G = g / n, B = bl / n;
        return { luma: +(0.2126 * R + 0.7152 * G + 0.0722 * B).toFixed(1), rgb: [R, G, B].map(Math.round), black: +(black / n).toFixed(3), white: +(white / n).toFixed(3), redOverGreen: +(R / Math.max(G, 1)).toFixed(2) };
      }, png.toString('base64'))).catch(() => null);
      shots.push({ file, who, bubbles, light, heroFeet });
    }
    await page.waitForTimeout(500);
  }
  for (const code of hold) await page.keyboard.up(code);
  const qa = await page.evaluate(() => {
    const q = window.__qa;
    if (!q) return null;
    const f = [...q.frames].sort((a, b) => a - b), pct = (p) => +(f[Math.min(f.length - 1, Math.floor(f.length * p))] ?? 0).toFixed(1);
    const hitches = (() => { try { return String(window.game.hitches?.report?.(12) ?? ''); } catch { return ''; } })();
    const doings = (() => { try { return window.game.keepPeople?.doings?.(window.game.player.walker.pos, 12) ?? ''; } catch { return ''; } })();
    return {
      frames: { n: f.length, p50: pct(0.5), p95: pct(0.95), max: pct(1), over33: f.filter((x) => x > 33).length },
      bodies: [...q.seen.values()].map(({ last, ...r }) => r),
      hero: q.hero.filter((_, i) => i % 4 === 0),
      heroInSolid: q.heroInSolid,
      overlaps: [...q.overlaps].filter(([, n]) => n > 2).map(([k, n]) => `${k} (${n})`),
      doings,
      hitches,
    };
  });
  const bad = (qa?.bodies ?? []).filter((b) => b.inSolid > 1 || b.stuck > 2 || b.jumps > 0);
  report.push({ scene: scene.name, query: scene.query, ready, loadMs, errors, warnings: warnings.slice(0, 20), shots, ...qa, bad: bad.map((b) => b.id) });
  console.log(`${scene.name}: ready ${ready} in ${loadMs} ms, ${errors.length} errors, frames p50 ${qa?.frames.p50} p95 ${qa?.frames.p95} (${qa?.frames.over33} > 33 ms), ${qa?.bodies.length ?? 0} bodies, hero in solid ${qa?.heroInSolid}, overlapping ${qa?.overlaps.join(', ') || 'none'}, flagged ${bad.map((b) => `${b.id} (solid ${b.inSolid}, stuck ${b.stuck}, lag ${b.maxLag.toFixed(1)}, jumps ${b.jumps})`).join('; ') || 'none'}`);
  for (const e of errors.slice(0, 8)) console.log(`  ERROR ${e}`);
  if (qa?.frames.over33 > 20 && qa.hitches) console.log(qa.hitches.split('\n').slice(0, 14).map((l) => `  ${l}`).join('\n'));
  await page.close();
}
writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 1));
writeFileSync(join(dir, 'report.txt'), report.map((r) => `${r.scene}: errors ${r.errors.length}, p95 ${r.frames?.p95} ms, light ${r.shots.map((s) => s.light ? `${s.light.luma}/${s.light.redOverGreen}` : '-').join(' ')} (luma/red÷green), hero in solid ${r.heroInSolid}, overlapping ${r.overlaps?.length ?? 0}, flagged ${r.bad.join(', ') || 'none'}`).join('\n') + '\n');
console.log(`written to ${dir}`);
await browser.close();
await server.close();
