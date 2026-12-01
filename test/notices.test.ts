import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '@futuremagic/core';
import { openLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import { Society } from '../src/people/society';
import { SMALL } from './small';

const { terrain } = openLand(parseSeed('adventron'), classic, SMALL);
const town = terrain.town('town:start')!;
// (Careless people, so that two days show it all: half of them drop something each day.)
(town as { inn: unknown }).inn = { ...town.inn!, notices: { ...town.inn!.notices!, chance: 0.5 } };
const world = { rain: () => 0, light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z) };
/** The open houses' people and one in three of the rest. */
const FOLK = classic.inhabitants!.filter((d, i) => d.home.building === 'smithy' || d.home.building === 'inn' || i % 3 === 0);

test('a lost thing goes on the inn\'s board: pinned by its owner with the day, read by others, taken down once it is back', () => {
  const s = new Society(1234, town, FOLK, world, 0);
  const posted = new Map<string, { author: string; about: string; posted: number }>();
  for (let t = 0; t <= 2 * 1440; t += 60) {
    s.advance(t);
    for (const n of s.things.find({}).filter((x) => x.kind === 'notice' && x.state.author !== undefined)) {
      posted.set(n.id, { author: String(n.state.author), about: String(n.state.about), posted: Number(n.state.posted) });
      // On the board, by whoever lost the thing, from a day when they had already missed it.
      const lost = s.things.get(String(n.state.about));
      assert.equal(lost.owner, n.state.author);
      assert.ok(Number(n.state.posted) >= Number(lost.state.known) && Number(lost.state.known) >= Number(lost.state.lost));
      assert.ok(s.things.kindOf(n.on!).id === 'notice-board', n.on);
    }
  }
  assert.ok(posted.size >= 2, `${posted.size} notices`);
  // Others know of them (read at the board, or told over a mug).
  const others = [...s.residents.keys()].filter((id) => s.community.beliefs(id, { predicate: 'notice_of' }, s.now).some((b) => b.atom.args.author !== id));
  assert.ok(others.length >= 3, others.join(' '));
  // One whose thing came back was taken down; none is up for a thing its owner knows is back.
  const down = [...posted].filter(([id]) => !s.things.has(id));
  assert.ok(down.length >= 1 && down.every(([, p]) => s.things.get(p.about).state.holder === p.author || Number(s.things.get(p.about).state.given) > 0), JSON.stringify(down));
  for (const n of s.things.find({}).filter((x) => x.kind === 'notice' && x.state.author !== undefined)) assert.ok(s.things.get(String(n.state.about)).state.told === undefined || n.state.settled !== undefined);
});
