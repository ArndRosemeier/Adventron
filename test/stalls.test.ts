import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Out, Frame } from '@futuremagic/settlement';
import { Things, offerSpots, spotPose } from '@futuremagic/things';
import { startLand } from './startLand';
import { classic } from '../src/setting/classic/index';
import { market } from '../src/setting/classic/market';
import { homes } from '../src/setting/classic/homes';
import { homeCatalogue, stallsOf } from '../src/world/furnish';
import { dealStalls, leftShare, lotsOf, payOut, purseOf, sellOne, waresOut, type Stallholder } from '../src/people/stalls';
import { Talks } from '../src/people/talk/talks';
import { Society } from '../src/people/society';
import { Character } from '../src/game/character';
import { buy, offerFor, priceOf, sell } from '../src/game/deals';
import { plainItem } from '../src/game/items';
import { drawWares } from '../src/render/things/wares';
import { WARE_LOOKS } from '../src/setting/contract';

const ware = (id: string) => market.wares.find((w) => w.id === id)!;
const stallsIn = (n: number, fish = 0) => {
  const things = new Things(homeCatalogue(homes));
  things.addArea({ id: 'stalls:t', outline: [[-50, -50], [50, -50], [50, 50], [-50, 50]], floor: 0, height: Infinity, noun: 'market', tags: ['outdoors'], doors: [] });
  for (let i = 0; i < n + fish; i++) things.create('market-stall', { id: `stall:t#${10 + i}`, x: i * 4, y: 0, z: 0, yaw: 0, area: 'stalls:t', state: { fixture: i, on: i < n ? 'stall' : 'fishstall' } });
  return things;
};
const P = (id: string, household: string, ...tags: string[]): Stallholder => ({ id, household, tags });

test("the stalls are dealt: the trader first, then each household's wares, the young one of the house keeps it, fishers the fish stalls", () => {
  const things = stallsIn(4, 1);
  const people = [
    P('hob', 'h:baker', 'baker', 'man', 'adult'), P('pip', 'h:baker', 'baker', 'servant', 'woman', 'young'),
    P('selwyn', 'h:merchant', 'merchant', 'man', 'old'), P('rosamund', 'h:merchant', 'woman', 'adult'),
    P('aldric', 'h:farm', 'farmer', 'man', 'adult'), P('gwen', 'h:farm', 'farmer', 'woman', 'adult'),
    P('ewan', 'h:fish', 'fisher', 'man', 'adult'), P('rowan', 'h:watch', 'guard', 'woman', 'adult'),
  ];
  const dealt = dealStalls(things.find({ area: 'stalls:t' }), people, market, 7);
  const of = (stall: string) => dealt.find((d) => d.stall === stall);
  assert.deepEqual([of('stall:t#10')?.ware, of('stall:t#10')?.keeper], ['goods', 'rosamund']);
  assert.ok(dealt.some((d) => d.ware === 'bread' && d.keeper === 'pip'), 'the baker\'s girl keeps the bread stall');
  assert.ok(dealt.some((d) => d.ware === 'produce' && (d.keeper === 'gwen' || d.keeper === 'aldric')));
  assert.equal(of('stall:t#14')?.ware, 'fish');
  assert.equal(of('stall:t#14')?.keeper, 'ewan');
  // One stall had no household left to keep it; the watch keeps none.
  assert.equal(dealt.length, 4);
  assert.ok(!dealt.some((d) => d.keeper === 'rowan'));
  assert.equal(new Set(dealt.map((d) => d.keeper)).size, dealt.length);
});

test('a stall sells what it set out each morning, its keeper buys with what is left of the day\'s purse, and all is set out again the next day', () => {
  const things = stallsIn(1), st = things.get('stall:t#10'), w = ware('bread');
  assert.equal(lotsOf(st, w, 3).find((l) => l.item === 'bread')!.left, 14);
  for (let i = 0; i < 14; i++) assert.ok(sellOne(things, st, w, 'bread', 3));
  assert.ok(!sellOne(things, st, w, 'bread', 3));
  assert.ok(leftShare(st, w, 3) < 0.35);
  assert.equal(lotsOf(st, w, 4).find((l) => l.item === 'bread')!.left, 14);
  const g = ware('goods');
  assert.ok(payOut(things, st, g, 300, 4));
  assert.equal(purseOf(st, g, 4), 100);
  assert.ok(!payOut(things, st, g, 101, 4));
  assert.equal(purseOf(st, g, 5), 400);
  assert.ok(waresOut(3 * 1440 + 10 * 60) && !waresOut(3 * 1440 + 22 * 60) && !waresOut(6 * 1440 + 10 * 60));
});

test('the hero buys bread for copper and sells a wolf pelt to the trader; what a keeper does not buy cannot be sold to them', () => {
  const hero = new Character(classic), things = stallsIn(1), st = things.get('stall:t#10');
  hero.coins = 3;
  const price = priceOf(classic.items, market, 'bread', hero.speech);
  assert.ok(price >= 1 && price <= 2);
  const b = buy(hero, classic.items, market, ware('bread'), things, st, 'bread', 1);
  assert.ok(b.done);
  assert.equal(hero.coins, 3 - price);
  assert.ok(hero.pack.some((i) => i.def === 'bread'));
  hero.coins = 0;
  const dear = buy(hero, classic.items, market, ware('bread'), things, st, 'honey-cake', 1);
  assert.ok(!dear.done && dear.why === 'dear');
  const pelt = plainItem(classic.items, 'wolf-pelt');
  hero.pack.push(pelt);
  assert.equal(offerFor(classic.items, market, ware('bread'), pelt, 0), null);
  const offer = offerFor(classic.items, market, ware('goods'), pelt, hero.speech)!;
  assert.ok(offer > 10 && offer < 35, `${offer}`);
  const s = sell(hero, classic.items, market, ware('goods'), things, st, pelt, 1);
  assert.ok(s.done);
  assert.equal(hero.coins, offer);
  assert.ok(!hero.pack.includes(pelt));
  // A keepsake is not for sale.
  assert.equal(offerFor(classic.items, market, ware('goods'), { ...plainItem(classic.items, 'locket'), keepsake: 'x' }, 0), null);
});

test('each kind of wares lies on the counter, and fewer of it as they are bought', () => {
  for (const look of WARE_LOOKS) {
    const draw = (left: number) => { const o = new Out(new Frame({ cx: 0, cz: 0, ux: 1, uz: 0, vx: 0, vz: 1, y: 1 }, [0, 0, 0])); drawWares(o, look, left, 5); return o; };
    const full = draw(1), few = draw(0.3);
    assert.ok(full.idx.length > 0, look);
    assert.ok(few.idx.length < full.idx.length, `${look}: fewer`);
    // On the counter (0.8 deep, 2.4 across), not floating far over it nor below it.
    for (let i = 0; i < full.pos.length; i += 3) {
      assert.ok(full.pos[i + 1] >= 1 - 1e-6 && full.pos[i + 1] < 1.5, `${look} height`);
      assert.ok(Math.abs(full.pos[i]) <= 0.45 && Math.abs(full.pos[i + 2]) <= 1.2, `${look} on the counter`);
    }
  }
});

const { terrain } = startLand();
const town = terrain.town('town:start')!;

test("the start town's stalls stand on its market and quay, each keeper behind the counter and its buyers before it, clear of walls", () => {
  const f = town.furnished(), stalls = f.things.find({ area: stallsOf(town.decision.id) });
  assert.ok(stalls.length >= 4, `${stalls.length} stalls`);
  for (const t of stalls) {
    const k = f.things.kindOf(t), fx = town.plan.fixtures.find((x) => x.id === t.state.fixture)!;
    const keeper = spotPose(t, k, k.offers[0], 0), buyer = spotPose(t, k, k.offers[1], 0);
    const along = (p: { x: number; z: number }) => (p.x - fx.x) * Math.cos(fx.yaw) + (p.z - fx.z) * Math.sin(fx.yaw);
    assert.ok(along(keeper) < -0.6 && along(buyer) > 1, `${t.id}: keeper behind, buyer before`);
    assert.equal(offerSpots(k, k.offers[1]).length, 3);
  }
});

test('a keeper of the start town stands at their stall in the market\'s hours and sells; buyers come only while it is kept', () => {
  const folk = classic.inhabitants!.filter((d) => ['pip', 'hob', 'elspeth', 'selwyn', 'rosamund'].includes(d.id));
  const world = { rain: () => 0, light: () => 1, height: (x: number, z: number) => terrain.height(x, z) };
  const s = new Society(5, town, folk, world, 1440 + 6 * 60);
  const keepers = folk.filter((d) => s.stallOf(d.id)).map((d) => d.id).sort();
  assert.deepEqual(keepers, ['pip', 'rosamund']);
  assert.equal(s.dealsIn('pip', s.now), null, 'not before the market opens');
  s.advance(1440 + 10.5 * 60);
  assert.equal(s.dealsIn('pip')?.id, 'bread');
  assert.equal(s.dealerFor('bread')?.id, 'pip');
  // Spoken to at her counter, she turns to the hero: she is still at her stall, its wares hers to show.
  const h = new Talks(s, classic.talk!, 5).withHero('pip', s.now);
  h.open(s.now);
  assert.equal(s.whereabouts('pip', s.now).activity, 'greet');
  assert.equal(s.dealsIn('pip')?.id, 'bread', 'greeting the hero at her counter');
  assert.ok(h.topics(s.now).length > 0);
  s.advance(1440 + 23 * 60);
  assert.equal(s.dealsIn('pip'), null, 'packed up at night');
});
