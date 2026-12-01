/**
 * The body's day check (`npm run check:bodies`, a slow check: needs `npm run packs`): the people's motion database
 * built from the real pack, then a smith, a daughter and a short one of their own sizes taken through a day at a smithy: to the
 * anvil and hammering, the forge with its tongs, the tub, the table to eat, a stool, the bed, the garden on their
 * knees, the woodpile, fetching, talking, and walks between, at the pace and with the turns a day has. Prints how far
 * a planted foot slid (aim: at most about 2 cm), how far a foot seen on the ground skated (turning on the spot
 * counted apart: aim none over 2 cm), how near the hammer's head came to the smith's own (a short smith too), the
 * fastest a joint turned against the fastest the motion capture itself turns (aim: no worse than the data), and the
 * smith's blows against the reference they are fitted to (strike.ts REF): where the hammer's face lands against the
 * anvil's, the ranges of the shoulder, elbow, wrist and trunk, the knees as a blow lands, the weight's shift and the
 * time between blows. At the forge: the tongs in hand nearly all the time, the hands at work (never stood still) and the
 * shoulders turned to the hearth.
 * Exits 1 when any is missed by far.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng } from '@futuremagic/core';
import { type BodyState, type FittedLike, GroundMeter, HEAD_ROOM, PersonBody, REF, SKULL, WORK_TOP, type Span, StrikeMeter, hammerHead, RESTS, SlideMeter, SnapMeter, bodyRig, restsOf, dataGround, dataSlide, dataTurnRate, peopleMotion } from '../../src/people/body';
import { boneIndex, cpuSearch, forward } from '@futuremagic/motion';

const PACK = join(process.cwd(), 'public/packs/human');
const DT = 1 / 60;
/** The fastest a foot may move going into or out of an activity (m/s): a quick step's swing. */
const SWING = 4;
/** The fastest a foot on the floor may slide going into or out of an activity (m/s): what a watcher sees as standing. */
const FLOOR_SLIDE = 0.15;
/** How far a hand may be from the hammer or tongs lying on the anvil as it takes them up or lays them down (m). */
const TOOLS_OFF = 0.06;
/** The things that lie at a work place when not in hand (the hammer and tongs; not an axe or a mug, carried to the work). */
const RESTED = new Set(Object.values(RESTS).flatMap((l) => [l.right?.thing, l.left?.thing]).filter((t): t is string => !!t));
/** The anvil's face: 0.55 m before the spot, 0.8 m up (the smithy's anvil on its stump). */
const ANVIL_AHEAD = 0.55, ANVIL_TOP = 0.8;
/** The forge's hearth: its middle before the spot, and its top (homes.ts: 1.1 m, 0.9 m high). */
const FORGE_AHEAD = 1.1, FORGE_TOP = 0.9;
/** The table at a meal: its middle before the stool, and its top. */
const TABLE_AHEAD = 0.5, TABLE_TOP = 0.75;

/** The smithy as the day check lays it out: spots (walker yaw: 0 faces -z) and how long each is kept. */
const DAY: { act: string; posture: 'stand' | 'sit' | 'lie' | 'kneel'; x: number; z: number; yaw: number; secs: number; surface?: number }[] = [
  { act: 'hammer', posture: 'stand', x: 4, z: 1, yaw: Math.PI / 2, secs: 40 },
  { act: 'stoke', posture: 'stand', x: 6.5, z: 3, yaw: 0, secs: 20 },
  { act: 'hammer', posture: 'stand', x: 4, z: 1, yaw: Math.PI / 2, secs: 30 },
  { act: 'quench', posture: 'stand', x: 3, z: 3.2, yaw: Math.PI, secs: 6 },
  { act: 'eat', posture: 'sit', x: -2, z: 4, yaw: -Math.PI / 2, secs: 25, surface: 0.45 },
  { act: 'mend', posture: 'sit', x: -2, z: 4, yaw: -Math.PI / 2, secs: 25, surface: 0.45 },
  { act: 'talk', posture: 'stand', x: -1, z: 1, yaw: Math.PI, secs: 15 },
  { act: 'fetch', posture: 'stand', x: -5, z: -2, yaw: 0, secs: 10 },
  { act: 'chop', posture: 'stand', x: -6, z: -4, yaw: -Math.PI / 2, secs: 20 },
  { act: 'tend', posture: 'kneel', x: -3, z: -7, yaw: 0, secs: 20 },
  { act: 'sit', posture: 'sit', x: 2, z: 5, yaw: Math.PI, secs: 15, surface: 0.45 },
  { act: 'idle', posture: 'stand', x: 0, z: 0, yaw: 0, secs: 10 },
  { act: 'sleep', posture: 'lie', x: 5, z: 6, yaw: Math.PI / 2, secs: 30, surface: 0.55 },
];

async function main(): Promise<void> {
  const t0 = performance.now();
  const bytes = async (p: string) => { const b = readFileSync(join(PACK, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const built = await peopleMotion(bytes);
  const shared = { db: built.db, search: cpuSearch(built.db), rig: built.rig, marks: built.marks };
  // The smith's own motion capture (public/packs/forge, `npm run packs` with PrivateAssets), or the fitted blows.
  const captured = Object.keys(built.marks ?? {}).length > 0;
  console.log(`database: ${built.db.frames} frames of ${built.db.clips.length} clips, built in ${(performance.now() - t0).toFixed(0)} ms; the smith's blows ${captured ? 'captured (forge clips)' : 'fitted (strike.ts)'}`);
  // The jogs from standing and to a stop (CMU 104) flip a foot over in a frame or two (up to 76 rad/s): a fault of
  // the capture, measured against as the fastest the motion turns it would let any snap through.
  const faults = ['jog start', 'locomotion 104_08', 'locomotion 104_10'];
  const data = dataTurnRate(built.db, 1, faults), data999 = dataTurnRate(built.db, 0.999, faults), own = dataSlide(built.db);
  const ownGround = dataGround(built.db);
  let strikeOk = true;
  let mealOk = true;
  let worstBed = 0;
  let worstJump = 0, worstSwing = 0, worstThrough = 0, worstRoom = Infinity, worstHeld = 0, worstSnap = 0, worstShare = 0, worstSkate = 0, worstTurning = 0;
  for (const [who, scale, seed] of [['smith', 1.04, 11], ['daughter', 0.93, 12], ['a short one', 0.85, 13]] as const) {
    const rig = bodyRig(scaled(built.fitted, scale));
    const body = new PersonBody(shared, rig, { seed });
    const slide = new SlideMeter(rig.skeleton), held = new SlideMeter(rig.skeleton), snap = new SnapMeter(rig.skeleton), ground = new GroundMeter(rig.skeleton);
    const rng = new Rng(seed);
    let frames = 0, walking = 0, snapWhat = '', lastYaw = 0, headRoom = Infinity;
    const sk = rig.skeleton, hr = new Float64Array(sk.names.length * 4), hp = new Float64Array(sk.names.length * 3);
    const hand = boneIndex(sk, 'hand_r'), head = boneIndex(sk, 'head'), heels = [boneIndex(sk, 'foot_l'), boneIndex(sk, 'foot_r')];
    // The heel's height standing (the bind pose stands on the ground): under it, a foot is through the floor.
    forward(sk, sk.rotations, 0, sk.offsets.subarray(sk.root * 3, sk.root * 3 + 3), 0, hr, hp);
    const heel = hp[heels[0] * 3 + 1];
    let through = 0, throughWhat = '', top = 0;
    // The hips' furthest move in a frame (a body put somewhere at once), and the feet's fastest going into or out of
    // an activity (a leg swung off a bed): each with what played.
    let jump = 0, jumpWhat = '', swing = 0, swingWhat = '';
    // A foot on the floor going into or out of an activity (sitting down, off a bed, standing up): how fast it slid
    // along the floor at most, and for how many frames over FLOOR_SLIDE (a foot down does not move).
    let floorSlide = 0, floorSlideWhat = '', floorSliding = 0, bedSlide = 0;
    // At a meal: the frames with both hands on the table's top (within 6 cm over it), of those eating, and how often
    // a hand went up from it (15 cm and more: to the mouth) and back.
    let meal = 0, onTable = 0, lifts = 0, lifted = false;
    // The hammer and tongs: how often taken up or laid down, and how far a hand was from them as it did.
    let held0 = false, toolMoves = 0, toolsOff = 0, lastAnvil: BodyState['act'] = null;
    // Mending at the table: the frames with both hands at the work on its top (within 6 cm over it, or the right drawing
    // the thread: up to 20 cm), and how often the right one drew it.
    let mend = 0, atWork = 0, draws = 0, drawing = false;
    // At the forge: the frames at it, with the tongs in hand, the hands' travel and the head's lowest and highest.
    let forge = 0, forgeTongs = 0, forgeHands = 0, headLo = Infinity, headHi = -Infinity, forgeAway = 0;
    const clavicles = [boneIndex(sk, 'clavicle_l'), boneIndex(sk, 'clavicle_r')];
    const forgeWas: number[] = [];
    const hands = [boneIndex(sk, 'hand_l'), boneIndex(sk, 'hand_r')];
    const prevAt: number[][] = [];
    const hipsFeet = [boneIndex(sk, 'pelvis'), ...heels];
    const pelvis = boneIndex(sk, 'pelvis');
    const blows = new StrikeMeter(sk, hammerHead, SKULL);
    const tick = (st: BodyState) => {
      body.update(DT, st);
      slide.see(body.pose, body.place, [body.footPlanted(0), body.footPlanted(1)], body.playing);
      held.see(body.pose, body.place, [body.footLocked(0), body.footLocked(1)], body.playing);
      // Turning nearly on the spot: the case a planted foot is likeliest to skate in.
      const rate = Math.abs(Math.atan2(Math.sin(body.place.yaw - lastYaw), Math.cos(body.place.yaw - lastYaw))) / DT;
      lastYaw = body.place.yaw;
      const turning = frames > 0 && rate > 1.2 && body.matcher.speed() * body.size < 0.5;
      // (Going into and out of sitting and lying too: sitting down, getting off a bed, the feet on the floor.)
      const onFloor = body.mode === 'walk' || body.player.posture === 'stand' || !body.player.loopsNow;
      ground.see(body.pose, body.place, onFloor, `${turning ? 'turning: ' : ''}${body.playing} @${frames}`, body.mode === 'act' ? body.player.floorY : body.place.y);
      // Feet through the floor (all day: sitting and lying too), and how high a body lying down is.
      forward(sk, body.pose.rotations, 0, body.pose.root, 0, hr, hp);
      for (const b of heels) {
        const under = st.y + heel - (body.place.y + hp[b * 3 + 1]);
        if (under > through) { through = under; throughWhat = `${body.playing} @${frames}`; }
      }
      hipsFeet.forEach((b, i) => {
        const c = Math.cos(body.place.yaw), sn = Math.sin(body.place.yaw), x = hp[b * 3], z = hp[b * 3 + 2];
        const w = [body.place.x + c * x + sn * z, body.place.y + hp[b * 3 + 1], body.place.z - sn * x + c * z], p = prevAt[i];
        prevAt[i] = w;
        if (!p || frames === 0) return;
        const d = Math.hypot(w[0] - p[0], w[1] - p[1], w[2] - p[2]);
        if (i === 0 && d > jump) { jump = d; jumpWhat = `${body.playing} @${frames}`; }
        if (i > 0 && body.mode === 'act' && !body.player.loopsNow && d / DT > swing) { swing = d / DT; swingWhat = `${body.playing} @${frames}`; }
        // (Both frames' heels within 2 cm of the floor: a foot set down or not yet lifted.)
        const floor = body.mode === 'act' ? body.player.floorY : st.y, low = (y: number) => y - floor < heel + 0.02 * scale;
        // (Sat at it too: the feet that sitting down set on the floor stay there.)
        if (i > 0 && body.mode === 'act' && (!body.player.loopsNow || body.player.posture === 'sit') && low(w[1]) && low(p[1])) {
          const v = Math.hypot(w[0] - p[0], w[2] - p[2]) / DT;
          if (v > FLOOR_SLIDE) floorSliding++;
          if (v > floorSlide) { floorSlide = v; floorSlideWhat = `${body.playing} @${frames}`; }
          if (body.playing.startsWith('sleep/')) bedSlide = Math.max(bedSlide, v);
        }
      });
      if (body.mode === 'act' && body.playing.startsWith('stoke/loop')) {
        forward(sk, body.pose.rotations, 0, body.pose.root, 0, hr, hp);
        const now = [...hands.flatMap((b) => [hp[b * 3], hp[b * 3 + 1], hp[b * 3 + 2]]), body.place.x, body.place.z];
        if (forge > 0) forgeHands += Math.hypot(...now.map((v, i) => v - forgeWas[i]));
        forgeWas.splice(0, now.length, ...now);
        headLo = Math.min(headLo, hp[head * 3 + 1]); headHi = Math.max(headHi, hp[head * 3 + 1]);
        forge++;
        if (body.holdingLeft === 'tongs') forgeTongs++;
        // How far the shoulders are turned from the hearth (the way they face: square to the line between them).
        const [l, r] = clavicles, sx = hp[l * 3] - hp[r * 3], sz = hp[l * 3 + 2] - hp[r * 3 + 2], c = Math.cos(body.place.yaw), sn = Math.sin(body.place.yaw);
        const w = st.act?.work, faces = Math.atan2(c * -sz + sn * sx, -sn * -sz + c * sx);
        if (w) forgeAway += Math.abs(Math.atan2(Math.sin(faces - Math.atan2(w.x - body.place.x, w.z - body.place.z)), Math.cos(faces - Math.atan2(w.x - body.place.x, w.z - body.place.z))));
      }
      if (body.mode === 'act' && body.playing.startsWith('mend/loop')) {
        mend++;
        const [l, r] = hands.map((b) => body.place.y + hp[b * 3 + 1] - rig.soles - TABLE_TOP);
        if (l > -0.02 && l < 0.06 && r > -0.02 && r < 0.2) atWork++;
        const up = r > 0.08;
        if (up && !drawing) draws++;
        drawing = up;
      }
      if (body.mode === 'act' && body.playing.startsWith('eat/loop')) {
        meal++;
        const over = hands.map((b) => body.place.y + hp[b * 3 + 1] - rig.soles - TABLE_TOP);
        if (over.every((h) => h > -0.02 && h < 0.06)) onTable++;
        const up = over.some((h) => h > 0.15);
        if (up && !lifted) lifts++;
        lifted = up;
      }
      // Lying: the hips over the floor (the ankle is about 7 cm over the ground standing).
      if (body.mode === 'act' && body.player.posture === 'lie' && body.player.loopsNow) top = Math.max(top, body.place.y + hp[pelvis * 3 + 1] - (heel - 0.073 * scale) - st.y);
      // The hammer's head against the person's own (the skull's middle, a little over the head bone).
      if (st.hold === 'hammer') {
        forward(sk, body.pose.rotations, 0, body.pose.root, 0, hr, hp);
        const h = hammerHead(hr, hp, hand);
        headRoom = Math.min(headRoom, Math.hypot(h[0] - hp[head * 3], h[1] - hp[head * 3 + 1] - SKULL * scale, h[2] - hp[head * 3 + 2]));
      }
      if (body.holding === 'hammer' && body.working > 0.99) blows.see(body, ANVIL_TOP + WORK_TOP, rig.soles, DT);
      // The hammer and tongs taken up from the anvil and laid down on it: the hands at them as they go into them or out.
      // (And the forge's tongs from its hearth's edge.)
      const holds = RESTED.has(body.holding ?? '') || RESTED.has(body.holdingLeft ?? ''), tooled = st.act?.work && (st.act.id === 'hammer' || st.act.id === 'stoke'), anvil = tooled ? st.act : lastAnvil;
      if (tooled) lastAnvil = st.act;
      if (holds !== held0 && anvil?.work) {
        const rest = restsOf(anvil.id === 'hammer' ? 'anvil' : 'forge', anvil, anvil.work);
        forward(sk, body.pose.rotations, 0, body.pose.root, 0, hr, hp);
        const c = Math.cos(body.place.yaw), sn = Math.sin(body.place.yaw);
        for (const [b, at] of [[boneIndex(sk, 'hand_r'), rest.right?.hand], [boneIndex(sk, 'hand_l'), rest.left?.hand]] as const) {
          if (!at) continue;
          const x = hp[b * 3], z = hp[b * 3 + 2];
          const d = Math.hypot(body.place.x + c * x + sn * z - at.x, body.place.y + hp[b * 3 + 1] - rig.soles - at.y, body.place.z - sn * x + c * z - at.z);
          toolsOff = Math.max(toolsOff, d);
        }
        toolMoves++;
      }
      held0 = holds;
      const was = snap.worst;
      snap.see(body.pose, DT);
      if (snap.worst > was) snapWhat = `${body.playing}, ${body.mode}`;
      frames++;
    };
    for (const step of DAY) {
      // The game walks the person to within a stride of the spot, its own way (the walker's facing and speed)...
      const pace = rng.range(1.1, 1.45);
      for (let guard = 0; guard < 60 * 40; guard++) {
        const dx = step.x - body.place.x, dz = step.z - body.place.z, d = Math.hypot(dx, dz);
        if (d < 0.8) break;
        const v = Math.min(pace, d), yaw = Math.atan2(-dx, -dz);
        tick({ x: body.place.x + (dx / d) * v * DT, y: 0, z: body.place.z + (dz / d) * v * DT, yaw, want: { vx: (dx / d) * v, vz: (dz / d) * v, yaw } });
        walking++;
      }
      // ... and hands it the spot: it walks on, goes in and stays.
      const ahead = (d: number, y: number) => ({ work: { x: step.x - Math.sin(step.yaw) * d, y, z: step.z - Math.cos(step.yaw) * d } });
      const work = step.act === 'hammer' ? ahead(ANVIL_AHEAD, ANVIL_TOP) : step.act === 'stoke' ? ahead(FORGE_AHEAD, FORGE_TOP) : step.act === 'eat' || step.act === 'mend' ? ahead(TABLE_AHEAD, TABLE_TOP) : {};
      const act = { id: step.act, posture: step.posture, x: step.x, y: 0, z: step.z, yaw: step.yaw, ...(step.surface ? { surface: step.surface } : {}), ...work };
      let went = false;
      for (let t = 0; t < step.secs; t += DT) {
        if (!went && body.mode === 'act') { went = true; if (process.env.ARRIVALS) console.log(`    ${who} at ${step.act}: ${(body.arrivedOff * 100).toFixed(0)} cm off`); }
        tick({ x: body.place.x, y: 0, z: body.place.z, yaw: step.yaw, act, hold: step.act === 'hammer' ? 'hammer' : null, look: { x: step.x - Math.sin(step.yaw) * 2, y: 1.2, z: step.z - Math.cos(step.yaw) * 2 } });
      }
      // (Against where the body is to stand for it: a smith's captured blows stand back off the spot, forged.ts.)
      const to = body.mode === 'act' ? body.player.spot ?? step : step, off = Math.hypot(body.place.x - to.x, body.place.z - to.z);
      if (body.mode !== 'act' || off > 0.1) console.log(`  ${who}: ${step.act} not reached (${body.mode}, ${off.toFixed(2)} m off)`);
    }
    for (let t = 0; t < 3; t += DT) tick({ x: body.place.x, y: 0, z: body.place.z, yaw: 0 });
    slide.close(); held.close(); ground.close();
    console.log(`${who} (x${scale}): ${(frames * DT / 60).toFixed(1)} min, ${(walking * DT).toFixed(0)} s walking`);
    console.log(`  feet held by the foot lock: ${held.contacts} contacts, slid at most ${(held.worst * 100).toFixed(1)} cm`);
    console.log(`  feet the motion has down: ${slide.contacts} contacts, ${share(slide)} over 2 cm, at most ${(slide.worst * 100).toFixed(1)} cm (${slide.where})`);
    const turns = ground.over.filter((x) => x.what.startsWith('turning'));
    console.log(`  feet on the ground (what is seen): ${ground.stays} stays, ${((100 * ground.over2cm) / Math.max(1, ground.stays)).toFixed(0)}% skating over 2 cm, at most ${(ground.worst * 100).toFixed(1)} cm (${ground.where}); turning on the spot: ${turns.length} skates, at most ${(Math.max(0, ...turns.map((x) => x.far)) * 100).toFixed(1)} cm`);
    for (const k of ground.over.filter((x) => x.far > 0.05).sort((a, b) => b.far - a.far).slice(0, 8)) console.log(`    skate ${(k.far * 100).toFixed(1)} cm: ${k.what}`);
    worstSkate = Math.max(worstSkate, ground.worst);
    worstTurning = Math.max(worstTurning, ...turns.map((x) => x.far));
    console.log(`  lying in bed (its top 55 cm up): the hips ${(top * 100).toFixed(0)} cm over the floor`);
    console.log(`  a heel went ${(through * 100).toFixed(1)} cm through the floor at most (${throughWhat})`);
    worstThrough = Math.max(worstThrough, through);
    console.log(`  the hips moved ${(jump * 100).toFixed(1)} cm in a frame at most (${jumpWhat}); feet going into or out of an activity at most ${swing.toFixed(1)} m/s (${swingWhat})`);
    console.log(`  feet on the floor going into or out of an activity or sat at it: slid at most ${floorSlide.toFixed(2)} m/s (${floorSlideWhat}), ${floorSliding} frames over ${FLOOR_SLIDE}; getting into bed and out of it ${bedSlide.toFixed(2)} m/s`);
    worstJump = Math.max(worstJump, jump); worstSwing = Math.max(worstSwing, swing); worstBed = Math.max(worstBed, bedSlide);
    console.log(`  at the meal: both hands on the table ${((100 * onTable) / Math.max(1, meal)).toFixed(0)}% of the time, a hand up from it ${lifts} times`);
    mealOk = mealOk && meal > 0 && onTable / meal > 0.5 && lifts >= 1;
    console.log(`  mending at the table: both hands at the work ${((100 * atWork) / Math.max(1, mend)).toFixed(0)}% of the time, the thread drawn ${draws} times`);
    mealOk = mealOk && mend > 0 && atWork / mend > 0.8 && draws >= 3;
    const forgeMoves = forgeHands / Math.max(1e-6, forge * DT);
    const away = (forgeAway / Math.max(1, forge)) * 180 / Math.PI;
    console.log(`  at the forge: the tongs in hand ${((100 * forgeTongs) / Math.max(1, forge)).toFixed(0)}% of the time, the hands moving ${forgeMoves.toFixed(2)} m/s, the head up and down ${((headHi - headLo) * 100).toFixed(0)} cm, the shoulders turned ${away.toFixed(0)} deg from the hearth`);
    mealOk = mealOk && forge > 0 && forgeTongs / forge > 0.8 && forgeMoves > 0.15 && away < 40;
    console.log(`  the hammer's head came within ${(headRoom * 100).toFixed(0)} cm of the middle of the head`);
    worstRoom = Math.min(worstRoom, headRoom);
    console.log(`  fastest joint ${snap.worst.toFixed(1)} rad/s (${snap.where}, ${snapWhat})`);
    strikeOk = reportBlows(blows, scale, captured) && strikeOk;
    console.log(`  the hammer and tongs taken up from the anvil, or the forge's tongs from its edge, or laid down there ${toolMoves} times, a hand ${(toolsOff * 100).toFixed(1)} cm from them at most`);
    strikeOk = strikeOk && toolMoves >= 6 && toolsOff < TOOLS_OFF;
    const by = new Map<string, number[]>();
    for (const sl of slide.over) { const k = sl.what.replace(/ \(mirrored\)/, ''); by.set(k, [...(by.get(k) ?? []), sl.far]); }
    for (const [k, v] of [...by].sort((a, b) => Math.max(...b[1]) - Math.max(...a[1]))) console.log(`    ${v.length} x up to ${(Math.max(...v) * 100).toFixed(1)} cm: ${k}`);
    worstHeld = Math.max(worstHeld, held.worst); worstSnap = Math.max(worstSnap, snap.worst); worstShare = Math.max(worstShare, slide.over2cm / Math.max(1, slide.contacts));
  }
  console.log(`the motion capture's feet on the ground: ${ownGround.stays} stays, ${((100 * ownGround.over2cm) / Math.max(1, ownGround.stays)).toFixed(0)}% skating over 2 cm, at most ${(ownGround.worst * 100).toFixed(1)} cm (${ownGround.where})`);
  console.log(`the motion capture itself: fastest joint ${data.toFixed(1)} rad/s (99.9th percentile ${data999.toFixed(1)}); its feet down: ${own.contacts} contacts, ${share(own)} over 2 cm, at most ${(own.worst * 100).toFixed(1)} cm (${own.where})`);
  // (A foot swung off a bed or into a step onto a seat: no faster than a quick step's swing.)
  // Held feet do not slide; joints turn no faster than the capture's; feet slip no more often than the capture's; no
  // foot seen on the ground skates further than the capture's own do, and none turning on the spot over 2 cm; the
  // raised hammer stays clear of the head, a short smith's too; no heel goes through the floor.
  const ok = worstHeld < 0.02 && worstSnap <= data * 1.05 && worstShare <= own.over2cm / Math.max(1, own.contacts)
    && worstSkate <= ownGround.worst && worstTurning <= 0.02 && worstRoom >= HEAD_ROOM - 0.02 && worstThrough < 0.02 && strikeOk
    && worstJump < 0.15 && worstSwing < SWING && worstBed < FLOOR_SLIDE && mealOk;
  console.log(ok ? 'ok' : 'MISSED');
  process.exit(ok ? 0 : 1);
}

/**
 * The blows against the reference (strike.ts REF) and what smithing asks: the face lands on the anvil's face (within
 * 3 cm, never through it), the shoulder lifts the arm (its range at least 60 deg, the top within 30 deg of the
 * reference's), the elbow opens (at least 40 deg of range) and the wrist cocks (at least 20 deg), the trunk bends into
 * the blow at least as far as the reference's 8 deg and turns, the knees are bent as a blow lands (at least 10 deg),
 * the hips go forward (at least 1.5 cm), about a blow a second (0.75 to 1.3 s), and the head is kept clear.
 */
function reportBlows(m: StrikeMeter, scale: number, captured: boolean): boolean {
  const r = (x: Span) => `${x.lo.toFixed(0)}..${x.hi.toFixed(0)}`, mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  const ref = (c: readonly number[]) => `${Math.min(...c).toFixed(0)}..${Math.max(...c).toFixed(0)}`;
  const land = m.landing, worstLand = Math.max(0, ...land.map(Math.abs)), knee = mean(m.knees), period = mean(m.periods);
  console.log(`  blows: ${land.length}, the face landing ${(Math.min(...land) * 100).toFixed(1)}..${(Math.max(...land) * 100).toFixed(1)} cm against the work's top (the anvil's face and the bar in the tongs), the elbow bent ${mean(m.bends).toFixed(0)} deg as it lands (${Math.min(...m.bends).toFixed(0)}..${Math.max(...m.bends).toFixed(0)})`);
  console.log(`    shoulder ${r(m.shoulder)} deg (reference ${ref(REF.shoulder)}), elbow ${r(m.elbow)} (${ref(REF.elbow)}), wrist ${r(m.wrist)} (${ref(REF.wrist)})`);
  console.log(`    trunk lean ${r(m.lean)} deg (reference ${ref(REF.lean)}), turn ${r(m.twist)}; knees as a blow lands ${knee.toFixed(0)} deg (reference front ${REF.kneeFront[0]}, back ${REF.kneeBack[0]}); hips forward and back over the feet ${(mean(m.shifts) * 100).toFixed(1)} cm a blow`);
  console.log(`    ${period.toFixed(2)} s a blow (reference ${REF.durations.reduce((a, b) => a + b, 0).toFixed(2)}); the head came within ${(m.room * 100).toFixed(0)} cm of the head`);
  // The face lands on the work, never under its top (into the tongs' bar), the arm nearly straight (10 to 20 deg in
  // a real blow; an anvil at a smith's height: a shorter body reaches up to it, its elbow bent). (A captured smith's
  // shoulder goes as high as his own: the reference's top is a generated video's.)
  const sh = m.shoulder.hi - m.shoulder.lo, ok = land.length > 10 && worstLand < 0.03 && Math.min(...land) > -0.01 && (scale < 1 || mean(m.bends) <= 25) && sh >= 60 && (captured || Math.abs(m.shoulder.hi - Math.max(...REF.shoulder)) < 30)
    && m.elbow.hi - m.elbow.lo >= 40 && m.wrist.hi - m.wrist.lo >= 20 && m.lean.hi - m.lean.lo >= 8 && m.twist.hi - m.twist.lo >= 3 && knee >= 10
    && mean(m.shifts) >= 0.015 * scale && period > 0.75 && period < 1.3 && m.room >= HEAD_ROOM - 0.02;
  if (!ok) console.log('    the blows MISSED');
  return ok;
}

/** The share of contacts whose foot moved over 2 cm. */
function share(m: SlideMeter): string {
  return `${((100 * m.over2cm) / Math.max(1, m.contacts)).toFixed(0)}%`;
}

/** The fitted skeleton `k` times its size (a taller or shorter person). */
function scaled(f: FittedLike, k: number): FittedLike {
  return { ...f, localPositions: f.localPositions.map((p) => Array.from(p, (v) => v * k)) };
}

void main();
