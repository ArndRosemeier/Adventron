import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { HeroCamera } from '../src/app/heroCamera';
import type { WalkWorld } from '../src/game/walker';

// A talk's camera: both heads in the frame, never inside a house or with a wall between it and either talker, and
// past whoever stands about. The hero stands at the origin, the one talked to 1.5 m before them (+z).
(globalThis as { window?: unknown }).window ??= { addEventListener() { /* no events in a test */ } };
const el = { addEventListener() { /* nor here */ } } as unknown as HTMLElement;

/** A house on flat land: the box x0..x1, z0..z1 (null: none). */
type Box = readonly [number, number, number, number] | null;
const outside = (b: Box, x: number, z: number): number => (b ? Math.hypot(Math.max(b[0] - x, 0, x - b[1]), Math.max(b[2] - z, 0, z - b[3])) : Infinity);

function world(b: Box): WalkWorld {
  return {
    height: () => 0,
    rockSurface: () => null,
    sightSurface: (x, _y, z) => (b ? outside(b, x, z) : null),
    waterLevel: () => null,
    wall: (x, z, r) => outside(b, x, z) < r,
  };
}

const HEAD = new Vector3(0, 1.6, 0), AT = new Vector3(0, 1.1, 1.5);

function talk(b: Box, others: { x: number; z: number }[] = []) {
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 500), cam = new HeroCamera(camera, el, world(b));
  cam.solid = (x, _y, z, r) => outside(b, x, z) < r;
  cam.frameTalk(true, HEAD, AT, others);
  const seen = (p: Vector3) => { const q = p.clone().project(camera); return Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && q.z < 1; };
  return { eye: camera.position.clone(), shot: cam.talkShot, hero: seen(HEAD), them: seen(new Vector3(AT.x, AT.y + 0.5, AT.z)) };
}

test('talk camera: in the open, over the shoulder with both heads in the frame', () => {
  const t = talk(null);
  assert.ok(t.shot && t.shot.cost < 1, `cost ${t.shot?.cost} eye ${t.eye.toArray().map((v) => v.toFixed(2))}`);
  assert.ok(t.eye.z < 0, 'behind the hero');
  assert.ok(t.hero && t.them, 'both heads seen');
});

test('talk camera: a house close behind the hero, the camera is not inside it and sees both', () => {
  const house: Box = [-6, 6, -8, -0.6];
  const t = talk(house);
  assert.ok(t.shot, 'a shot is found');
  assert.ok(outside(house, t.eye.x, t.eye.z) >= 0.3, `camera ${t.eye.x.toFixed(2)},${t.eye.z.toFixed(2)} is in the house`);
  assert.ok(t.hero && t.them, 'both heads seen');
  assert.ok(t.shot.cost < 100, 'no wall between');
});

test('talk camera: a wall at the right shoulder, the shot is taken from the left', () => {
  const t = talk([0.25, 4, -4, 0.2]);
  assert.ok(t.eye.x < 0, `camera at x ${t.eye.x.toFixed(2)}`);
  assert.ok(t.hero && t.them);
});

test('talk camera: someone standing in the over-shoulder shot is looked past', () => {
  const free = talk(null).eye;
  // Stand them on the first shot's line, halfway to the one talked to.
  const t = talk(null, [{ x: (free.x + AT.x) / 2, z: (free.z + AT.z) / 2 }]);
  assert.ok(t.eye.distanceTo(free) > 0.3, 'another shot is chosen');
  assert.ok(t.hero && t.them);
});
