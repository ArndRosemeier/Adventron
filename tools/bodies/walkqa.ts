/**
 * Walking QA: a body following a walker along ways the way the town's people walk, measured: foot skate, snaps over the
 * data's own p99.9 turn rate, matcher jumps, lag behind the game place, facing vs travel. `npm run qa:walk`
 * (SUM=1 one line a scenario, JUMPS=1 logs each jump, DUMP=dir writes joints). Needs `npm run packs`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boneIndex, cpuSearch, forward } from '@futuremagic/motion';
import { type BodyState, type FittedLike, PersonBody, SnapMeter, bodyRig, dataTurnRate, peopleMotion } from '../../src/people/body';

const PACK = join(process.cwd(), 'public/packs/human');
const DT = 1 / 60;

type Pt = [number, number];
interface Scenario { name: string; legs: { way: Pt[]; speed: number; pause: number }[]; every?: number }

function wayLen(w: Pt[]): number { let s = 0; for (let i = 1; i < w.length; i++) s += Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]); return s; }
function at(w: Pt[], d: number): { x: number; z: number; dx: number; dz: number } {
  for (let i = 1; i < w.length; i++) {
    const l = Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]);
    if (d <= l || i === w.length - 1) { const u = Math.min(1, d / l); const dx = (w[i][0] - w[i - 1][0]) / l, dz = (w[i][1] - w[i - 1][1]) / l; return { x: w[i - 1][0] + (w[i][0] - w[i - 1][0]) * u, z: w[i - 1][1] + (w[i][1] - w[i - 1][1]) * u, dx, dz }; }
    d -= l;
  }
  return { x: w[0][0], z: w[0][1], dx: 0, dz: 1 };
}
const wyaw = (dx: number, dz: number) => Math.atan2(-dx, -dz);

const circle = (r: number, n: number, turns = 1): Pt[] => Array.from({ length: n + 1 }, (_, i) => [r * Math.sin((2 * Math.PI * turns * i) / n), r - r * Math.cos((2 * Math.PI * turns * i) / n)] as Pt);
const SCEN: Scenario[] = [
  { name: 'straight, stop, back', legs: [{ way: [[0, 0], [0, -15]], speed: 1.3, pause: 3 }, { way: [[0, -15], [0, 0]], speed: 1.3, pause: 3 }] },
  { name: 'zigzag 90deg every 4m', legs: [{ way: [[0, 0], [0, -4], [4, -4], [4, -8], [0, -8], [0, -12], [4, -12]], speed: 1.3, pause: 2 }] },
  { name: '45deg corners', legs: [{ way: [[0, 0], [0, -5], [3.5, -8.5], [3.5, -13.5], [0, -17]], speed: 1.3, pause: 2 }] },
  { name: 'circle r3', legs: [{ way: circle(3, 48, 1.5), speed: 1.2, pause: 2 }] },
  { name: 'short hops', legs: [0, 1, 2, 3, 4].map((i) => ({ way: [[0, -2 * i], [i % 2 ? 1 : 0, -2 * i - 2]] as Pt[], speed: 1.2, pause: 1.5 })) },
  { name: 'slow 0.8', legs: [{ way: [[0, 0], [0, -6], [5, -6], [5, 0]], speed: 0.8, pause: 2 }] },
  { name: 'hurry 2.2, posed every 3rd', every: 3, legs: [{ way: [[0, 0], [0, -12], [6, -12], [6, 0]], speed: 2.2, pause: 1 }, { way: [[6, 0], [0, 0]], speed: 1.8, pause: 1 }] },
  { name: 'hurry 2.0', legs: [{ way: [[0, 0], [0, -12], [6, -12], [6, 0]], speed: 2.0, pause: 1 }] },
  { name: 'zigzag, posed every 4th frame', every: 4, legs: [{ way: [[0, 0], [0, -4], [4, -4], [4, -8], [0, -8], [0, -12], [4, -12]], speed: 1.3, pause: 2 }] },
];

async function main(): Promise<void> {
  const bytes = async (p: string) => { const b = readFileSync(join(PACK, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const built = await peopleMotion(bytes);
  const shared = { db: built.db, search: cpuSearch(built.db), rig: built.rig, marks: built.marks };
  const db = built.db;
  const data999 = dataTurnRate(db, 0.999, ['jog start', 'locomotion 104_08', 'locomotion 104_10']);
  console.log(`db ${db.frames} frames, data joint rate p99.9 ${data999.toFixed(1)} rad/s`);
  const only = process.argv[2];
  for (const sc of SCEN) {
    if (only && !sc.name.includes(only)) continue;
    const rig = bodyRig(built.fitted as FittedLike);
    const body = new PersonBody(shared, rig, { seed: 5 });
    const sk = rig.skeleton, nb = sk.names.length, wr = new Float64Array(nb * 4), wp = new Float64Array(nb * 3);
    const feet = [boneIndex(sk, 'foot_l'), boneIndex(sk, 'foot_r')], balls = [boneIndex(sk, 'ball_l'), boneIndex(sk, 'ball_r')];
    forward(sk, sk.rotations, 0, sk.offsets.subarray(sk.root * 3, sk.root * 3 + 3), 0, wr, wp);
    const ankle0 = wp[feet[0] * 3 + 1], ball0 = wp[balls[0] * 3 + 1], headB = boneIndex(sk, 'head'), head0 = wp[headB * 3 + 1] - ankle0;
    let low = 0, lowest = 1, lowWhat = '', overAlong = 0, overSide = 0, overAlongWhat = '', overSideWhat = '';
    const wr2 = new Float64Array(nb * 4), wp2 = new Float64Array(nb * 3);
    const snap = new SnapMeter(sk);
    const clips = new Map<string, number>();
    let frames = 0, skate = 0, skateFrames = 0, worstSkate = 0, under = 0, lagSum = 0, lagMax = 0, faceOff = 0, back = 0, moving = 0, ms = 0, snaps = 0, worstSnap = 0;
    const prevFoot: (number[] | null)[] = [null, null];
    let prevRot: Float32Array | null = null;
    // Cadence: foot strikes (a foot coming down) while moving, the ground covered then, and the clip's own speed.
    let strikes = 0, movingT = 0, covered = 0, dataSpeed = 0;
    const down = [false, false];
    let prevRaw: Float32Array | null = null, rawSnaps = 0;
    let lastJumps = body.matcher.jumps;
    const snapWhere = new Map<string, number>();
    const dump = process.env.DUMP ? { parents: Array.from(sk.parents), names: sk.names, frames: [] as unknown[] } : null;
    const jumps0 = body.matcher.jumps;
    let px = 0, pz = 0, pyaw = 0, gx = 0, gz = 0, owed = 0, tick = 0;
    const every = sc.every ?? 1;
    const step = (st: BodyState) => {
      owed += DT;
      if (++tick % every) return;
      const t0 = performance.now();
      body.update(owed, st);
      ms += performance.now() - t0;
      const dt = owed; owed = 0;
      frames++;
      const p = body.place, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      forward(sk, body.pose.rotations, 0, body.pose.root, 0, wr, wp);
      // Crouched: the head under 80% of its height standing (over the lower ankle).
      // Stride: the feet apart along the way and across it (body frame), against the raw motion's.
      { const mp = body.matcher.pose; forward(sk, mp.rotations, 0, mp.root, 0, wr2, wp2);
        const along = Math.abs(wp[feet[0] * 3 + 2] - wp[feet[1] * 3 + 2]), side = Math.abs(wp[feet[0] * 3] - wp[feet[1] * 3]);
        const rAlong = Math.abs(wp2[feet[0] * 3 + 2] - wp2[feet[1] * 3 + 2]) * body.size, rSide = Math.abs(wp2[feet[0] * 3] - wp2[feet[1] * 3]) * body.size;
        if (along - rAlong > overAlong) { overAlong = along - rAlong; overAlongWhat = `${body.playing} ${along.toFixed(2)} vs ${rAlong.toFixed(2)}`; }
        if (side - rSide > overSide) { overSide = side - rSide; overSideWhat = `${body.playing} ${side.toFixed(2)} vs ${rSide.toFixed(2)}`; } }
      { const hr = body.stature().tall; if (hr < 0.8) low++; if (hr < lowest) { lowest = hr; lowWhat = body.playing ?? ''; } }
      for (let k = 0; k < 2; k++) {
        const o = feet[k] * 3, ob = balls[k] * 3;
        const w = [p.x + c * wp[o] + s * wp[o + 2], wp[o + 1], p.z - s * wp[o] + c * wp[o + 2], p.x + c * wp[ob] + s * wp[ob + 2], wp[ob + 1], p.z - s * wp[ob] + c * wp[ob + 2]];
        under = Math.max(under, ankle0 - 0.02 - w[1], ball0 - 0.02 - w[4]);
        const low = w[1] < ankle0 + 0.025 && w[4] < ball0 + 0.025;
        const q = prevFoot[k];
        if (q && low && q[6]) {
          const v = Math.min(Math.hypot(w[0] - q[0], w[2] - q[2]), Math.hypot(w[3] - q[3], w[5] - q[5])) / dt;
          if (v > 0.25) { skateFrames++; skate += v * dt; }
          worstSkate = Math.max(worstSkate, v);
        }
        prevFoot[k] = [...w, low ? 1 : 0];
        const pl = body.matcher.planted(k);
        if (pl && !down[k] && st.want) strikes++;
        down[k] = pl;
      }
      // snaps (per update; scaled by dt)
      if (prevRot) {
        for (let b = 0; b < nb; b++) {
          const o = b * 4, r = body.pose.rotations;
          const d = Math.abs(r[o] * prevRot[o] + r[o + 1] * prevRot[o + 1] + r[o + 2] * prevRot[o + 2] + r[o + 3] * prevRot[o + 3]);
          const rate = (2 * Math.acos(Math.min(1, d))) / dt;
          if (rate > data999) { snaps++; const key = sk.names[b] + ' @' + body.playing.replace('walk locomotion ', ''); snapWhere.set(key, (snapWhere.get(key) ?? 0) + 1); }
          worstSnap = Math.max(worstSnap, rate);
        }
      }
      prevRot = Float32Array.from(body.pose.rotations);
      if (prevRaw) for (const b of [boneIndex(sk, 'calf_l'), boneIndex(sk, 'calf_r'), boneIndex(sk, 'ball_l'), boneIndex(sk, 'ball_r')]) {
        const o = b * 4, r = body.matcher.pose.rotations;
        const d = Math.abs(r[o] * prevRaw[o] + r[o + 1] * prevRaw[o + 1] + r[o + 2] * prevRaw[o + 2] + r[o + 3] * prevRaw[o + 3]);
        if ((2 * Math.acos(Math.min(1, d))) / dt > data999 && body.mode === 'walk') rawSnaps++;
      }
      prevRaw = Float32Array.from(body.matcher.pose.rotations);
      const lag = Math.hypot(p.x - st.x, p.z - st.z); lagSum += lag; lagMax = Math.max(lagMax, lag);
      const vx = (p.x - px) / dt, vz = (p.z - pz) / dt, sp = Math.hypot(vx, vz);
      if (frames > 1 && st.want) { movingT += dt; covered += sp * dt; dataSpeed += body.matcher.speed() * body.size * dt; }
      if (frames > 1 && sp > 0.5) {
        moving++;
        const dir = Math.atan2(vx, vz), off = Math.abs(Math.atan2(Math.sin(dir - p.yaw), Math.cos(dir - p.yaw)));
        faceOff += off; if (off > 1.0) back++;
      }
      px = p.x; pz = p.z; pyaw = p.yaw;
      if (process.env.JUMPS && body.matcher.jumps !== lastJumps) { lastJumps = body.matcher.jumps; const f = body.matcher.frame, c = db.clips[db.clipOf[f]]; console.log(`   t=${(tick * DT).toFixed(2)} -> ${c.name} @${f - c.start}/${c.end - c.start} speed ${(body.matcher.speed()).toFixed(2)} lag ${lag.toFixed(2)}`); }
      if (dump) {
        const joints: number[] = [];
        for (let b = 0; b < nb; b++) { const o = b * 3; joints.push(+(p.x + c * wp[o] + s * wp[o + 2]).toFixed(3), +(p.y + wp[o + 1]).toFixed(3), +(p.z - s * wp[o] + c * wp[o + 2]).toFixed(3)); }
        dump.frames.push({ t: +(tick * DT).toFixed(3), j: joints, g: [st.x, st.z], yaw: +p.yaw.toFixed(3), gy: st.yaw, held: [body.footLocked(0), body.footLocked(1)], what: body.playing });
      }
      const name = body.playing.replace(/ \(mirrored\)/, '');
      clips.set(name, (clips.get(name) ?? 0) + 1);
    };
    let x = sc.legs[0].way[0][0], z = sc.legs[0].way[0][1], yaw = wyaw(0, -1);
    for (const leg of sc.legs) {
      const L = wayLen(leg.way), way = leg.way.flat();
      for (let d = 0; d < L; d += leg.speed * DT) {
        const a = at(leg.way, d); x = a.x; z = a.z; yaw = wyaw(a.dx, a.dz);
        step({ x, y: 0, z, yaw, want: { vx: a.dx * leg.speed, vz: a.dz * leg.speed, yaw }, way, seen: true });
      }
      const e = at(leg.way, L); x = e.x; z = e.z;
      for (let t = 0; t < leg.pause; t += DT) step({ x, y: 0, z, yaw, want: null, way, seen: true });
    }
    const top = [...clips.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, c]) => `${n.replace('walk locomotion ', '')} ${(100 * c / frames).toFixed(0)}%`).join(', ');
    if (process.env.SUM) { console.log(`${sc.name.padEnd(30)} jumps ${String(body.matcher.jumps - jumps0).padStart(3)}  skate ${(skate * 100).toFixed(1).padStart(5)} cm  lag ${(lagSum / frames).toFixed(2)}/${lagMax.toFixed(2)}  face ${(faceOff / Math.max(1, moving) * 57.3).toFixed(0)}deg back ${back}  snaps ${snaps}  crouched ${low} (lowest ${(lowest * 100).toFixed(0)}% ${lowWhat}) stride +${(overAlong * 100).toFixed(0)} cm (${overAlongWhat}) apart +${(overSide * 100).toFixed(0)} cm (${overSideWhat})  pace ${(covered / Math.max(1e-6, movingT)).toFixed(2)} m/s (clip ${(dataSpeed / Math.max(1e-6, movingT)).toFixed(2)})  steps ${(strikes / Math.max(1e-6, movingT)).toFixed(2)}/s`); continue; }
    console.log(`\n== ${sc.name}`);
    console.log(`  skate: ${skateFrames} foot-frames >0.25 m/s on the ground, ${(skate * 100).toFixed(1)} cm total, worst ${worstSkate.toFixed(2)} m/s; under ground ${(under * 100).toFixed(1)} cm`);
    console.log(`  snaps: ${snaps} bone-frames over data p99.9, worst ${worstSnap.toFixed(1)} rad/s; jumps ${(body.matcher.jumps - jumps0)} in ${(frames * DT * every).toFixed(1)} s`);
    console.log(`  lag behind game: mean ${(lagSum / frames).toFixed(2)} m, max ${lagMax.toFixed(2)} m; facing vs travel mean ${(faceOff / Math.max(1, moving) * 57.3).toFixed(0)} deg, frames >57deg: ${back}/${moving}`);
    if (dump) (await import('node:fs')).writeFileSync(`${process.env.DUMP}/${sc.name.replace(/[^a-z0-9]+/gi, '_')}.json`, JSON.stringify(dump));
    console.log(`  raw matcher calf/ball snaps: ${rawSnaps}`);
    console.log('  snap bones: ' + [...snapWhere.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} x${v}`).join('; '));
    console.log(`  cost ${(ms / frames).toFixed(3)} ms/update; clips: ${top}`);
  }
}
void main();
