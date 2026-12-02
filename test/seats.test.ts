import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { offerSpots } from '@futuremagic/things';
import { startLand } from './startLand';
import { classic } from '../src/setting/classic/index';
import { castOf } from '../src/people/cast';
import { Society, type SocietyWorld } from '../src/people/society';

const { terrain } = startLand(), seed = parseSeed('adventron');

test(`everyone sitting in the start town sits on the seat, not up on a settle's high back`, () => {
  const town = terrain.town('town:start')!;
  const folk = castOf(seed, { id: 'town:start', plan: town.plan }, classic).slice(0, 2);
  const world: SocietyWorld = { rain: () => 0, light: () => 1, height: (x, z) => terrain.height(x, z) };
  const s = new Society(seed, town, folk, world, 0);
  let seats = 0, settles = 0;
  for (const t of s.things.find({})) {
    const k = s.things.kindOf(t);
    k.offers.forEach((o, oi) => offerSpots(k, o).forEach((sp, i) => {
      if (sp.posture !== 'sit') return;
      const p = s.placeOf(`spot:${t.id}|${oi}|${i}`);
      if (p.posture !== 'sit' || p.surface === undefined) return;
      seats++;
      if (t.kind === 'settle') settles++;
      const up = p.surface - p.y;
      assert.ok(up > 0.3 && up < 0.8, `${t.kind} ${t.id}: sat ${up.toFixed(2)} m over its floor`);
    }));
  }
  assert.ok(seats > 10 && settles > 0, `${seats} seats, ${settles} on a settle`);
});
