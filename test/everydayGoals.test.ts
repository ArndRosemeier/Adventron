/**
 * Everyday troubles grow into goals through the same machinery as any other (src/people/goals.ts): a thing lost is
 * looked for along the way one came and asked after on the board; a thing found and kept is asked back, and a refusal
 * leaves a grudge that is had out or spoken of; a house's store that runs short is ordered from whoever deals in it, who
 * fetches it from where it comes from and stacks it. Nobody here is written for: the same rules for anyone.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLand } from './startLand';
import { classic } from '../src/setting/classic/index';
import { Society } from '../src/people/society';
import { Talks } from '../src/people/talk/talks';
import type { InhabitantDef } from '../src/setting/contract';

const { terrain } = startLand();
const town = terrain.town('town:start')!;
const [cx, cz] = town.plan.centre;
const world = {
  rain: () => 0, light: (t: number) => Math.max(0, Math.sin((((t / 60) % 24) - 6) / 12 * Math.PI)), height: (x: number, z: number) => terrain.height(x, z),
  whereFrom: (from: string) => (from === 'woods' ? { x: cx - 300, z: cz + 100 } : from === 'village' ? { x: cx + 1500, z: cz } : null),
};
const H = (h: number) => h * 60;
const pick = (ids: readonly string[], traits?: Record<string, InhabitantDef['traits']>) =>
  classic.inhabitants!.filter((d) => ids.includes(d.id)).map((d) => (traits?.[d.id] ? { ...d, traits: traits[d.id] } : d));
const aims = (s: Society, id: string, from: number) => s.people.get(id).snapshot().log.filter((e) => e.t >= from && e.aim).map((e) => `${e.what} ${e.aim}`);
// (Nothing else dropped meanwhile.)
(town as { inn: unknown }).inn = { ...town.inn!, notices: { ...town.inn!.notices!, chance: 0 } };
const quiet = town;

test('a thing lost is missed, looked for along the way one came, and asked after on the board', () => {
  const s = new Society(1234, quiet, pick(['fenn', 'piers', 'tamsin', 'corwin', 'aldo']), world, H(8));
  s.advance(H(9));
  // Piers's purse falls in the square on his way, unseen, far from where anyone walks by.
  s.lose('purse:piers', 'coins', 'piers', cx + 400, cz + 400, H(9));
  for (let t = H(9); t <= H(33); t += 60) s.advance(t);
  const log = aims(s, 'piers', H(9));
  assert.ok(log.some((e) => e.startsWith('achieved ask_for_it:purse:piers') || e.startsWith('achieved retrace:purse:piers')), log.join(' | '));
  assert.ok(s.things.find({}).some((n) => n.state.about === 'purse:piers') || s.things.get('purse:piers').state.holder === 'piers', log.join(' | '));
});

test('a thing found and kept is asked back; refused, it rankles: liking falls, and one he trusts can talk him out of having it out', () => {
  const GRASPING = { openness: 0.4, conscientiousness: 0.05, extraversion: 0.5, agreeableness: 0.02, neuroticism: 0.3 };
  const s = new Society(77, quiet, pick(['piers', 'dunstan', 'bram', 'tamsin', 'corwin'], { dunstan: GRASPING }), world, H(8));
  s.advance(H(9));
  s.lose('pipe:piers', 'pipe', 'piers', cx + 5, cz, H(8));
  const x = s.things.get('pipe:piers');
  s.things.setState(x.id, { holder: 'dunstan', keep: 1, known: H(8) });
  s.community.record({ id: 'found pipe', time: H(8), atoms: [{ predicate: 'found', args: { thing: x.id, who: 'dunstan', owner: 'piers' } }], kind: 'found', place: 'town', lasting: true });
  s.community.witness('piers', 'found pipe', { time: H(8) });
  const before = s.community.relation('piers', 'dunstan', H(9))?.liking ?? 0;
  // Someone he trusts (the hero) is about: one try to talk him out of it, once he is set on it.
  s.community.acquaint('piers', { other: 'hero', familiarity: 0.8, trust: 0.95, liking: 0.6 }, H(9));
  const talks = new Talks(s, classic.talk!, 5);
  // Each time he is set on it, the hero tries again (new words, a new hearing) until he gives it up.
  let out: number | null = null;
  const tries: string[] = [];
  for (let t = H(9); t <= H(40); t += 30) {
    s.advance(t);
    const aim = s.people.get('piers').now(t).aim ?? '';
    if (out === null && (aim.startsWith('have_it_out:') || aim.startsWith('speak_of_it:'))) {
      const h = talks.withHero('piers', t), topic = h.topics(t).find((o) => o.deed?.kind === 'dissuade');
      assert.ok(topic, h.topics(t).map((o) => o.label).join(' | '));
      const said = h.choose(topic, t);
      tries.push(said.moment!);
      assert.ok(said.text.length > 0);
      if (said.moment === 'talkedOut') out = t;
    }
  }
  const log = aims(s, 'piers', H(9));
  assert.ok(log.some((e) => e.includes('ask_back:')), log.join(' | '));
  if (s.things.get(x.id).state.holder === 'piers') return;
  assert.ok((s.community.relation('piers', 'dunstan', s.now)?.liking ?? 0) < before, 'liking fell');
  assert.ok(out !== null, tries.join(' '));
  // Talked out of it: he takes it up again no sooner than the next day.
  const after = s.people.get('piers').snapshot().log.filter((e) => e.t > out! && e.t < out! + 1440 && e.what === 'plan' && /^(have_it_out|speak_of_it):/.test(e.aim ?? ''));
  assert.deepEqual(after, []);
});

test("a house's store run short is ordered from whoever deals in it, who fetches it from where it comes from and stacks it", () => {
  const s = new Society(1234, quiet, pick(['brannoc', 'wenna', 'hugh', 'wren']), world, H(6));
  const pile = s.things.find({}).find((x) => x.kind === 'woodpile' && s.things.get(x.id).area?.includes('smithy'))
    ?? s.things.find({}).find((x) => x.kind === 'woodpile')!;
  s.things.setState(pile.id, { logs: 4 });
  // (Up to three days: wood is fetched now and then among the day's other chores. Watched till the pile is full again,
  // before the hearth burns it down once more and the log of who saw to it moves on.)
  for (let t = H(6); t <= H(78) && s.things.get(pile.id).state.logs !== 12; t += 30) s.advance(t);
  const ordered = ['brannoc', 'wenna'].flatMap((id) => aims(s, id, H(6)));
  assert.ok(ordered.some((e) => e.includes('restock:wood')), ordered.join(' | '));
  assert.ok(aims(s, 'hugh', H(6)).some((e) => e.includes('deliver:wood')), aims(s, 'hugh', H(6)).join(' | '));
  assert.equal(s.things.get(pile.id).state.logs, 12, 'stacked full again');
});
