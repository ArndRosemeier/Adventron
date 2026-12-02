/**
 * The market's stalls and who keeps them (the new player's first dealings): each stall the town's plan stands on its
 * market or its quay (world/furnish.ts `layStalls`) goes, once, from the seed, to one kind of wares and one keeper:
 * the town's first market stall to its trader (who buys what an adventurer brings back), the rest to the households
 * whose trade fits (the baker's, a farm's, the cobbler's), the fish stalls to the fishers. The keeper is one of that
 * household, not its busiest: the baker's girl, the farmer's wife, the fisherman's lad before the master himself. Both
 * are kept on the stall's thing (its owner, its state), so they are saved with the town's things.
 *
 * What a stall has left today is in its state too: what it set out each morning less what has gone since, and the
 * copper its keeper still has to buy with. Pure.
 */
import { deriveSeed, hashToFloat } from '@futuremagic/core';
import type { Thing, Things, Value } from '@futuremagic/things';
import type { MarketDef, WareDef } from '../setting/contract';
import { MARKET_HOURS } from './day';

/** Someone of the town who might keep a stall: their id, household and tags. */
export interface Stallholder {
  readonly id: string;
  readonly household: string;
  readonly tags: readonly string[];
}

/** One stall dealt: its thing, its wares and its keeper. */
export interface Dealt {
  readonly stall: string;
  readonly ware: string;
  readonly keeper: string;
}

/** Each kind of wares is kept on at most this many stalls of one town (two farm stalls, not five). */
const MOST_ALIKE = 2;
/** Tags that keep one from a stall: a child, the watch, the sick. */
const NEVER: ReadonlySet<string> = new Set(['child', 'guard', 'priest', 'reeve', 'innkeeper', 'inn-staff', 'smith']);

/** The stall's kind of wares (undefined: nobody keeps it). */
export const wareOf = (market: MarketDef, t: Thing): WareDef | undefined => market.wares.find((w) => w.id === t.state.ware);

/**
 * How fitting `p` is to keep their household's stall of `ware` (lower is likelier): one of the trade's helpers or
 * young ones first, then one of the house who keeps no trade, the master last; the old only when nobody else is.
 */
function fit(p: Stallholder, ware: WareDef): number {
  const trade = ware.trades.some((x) => p.tags.includes(x));
  const old = p.tags.includes('elder') || p.tags.includes('old');
  return (old ? 10 : 0) + (trade ? (p.tags.includes('servant') || p.tags.includes('young') ? 0 : 3) : 2);
}

/**
 * Deal the town's stalls (`stalls`: their things) to kinds of wares and keepers among `people`. The market's stalls in
 * the order of their ids: the first to the trader (a household of its trades, else any that has someone to spare),
 * then each kind of wares in turn to a household of its trades not yet keeping one, round again for a second stall of
 * a kind while households are left; the fish stalls to the fishers. A stall nobody fits is left unkept. Pure.
 */
export function dealStalls(stalls: readonly Thing[], people: readonly Stallholder[], market: MarketDef, seed: number): Dealt[] {
  const houses = new Map<string, Stallholder[]>();
  for (const p of [...people].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (p.tags.some((t) => NEVER.has(t))) continue;
    houses.set(p.household, [...(houses.get(p.household) ?? []), p]);
  }
  const keeping = new Set<string>(), taken = new Set<string>(), count = new Map<string, number>();
  const tie = (id: string) => hashToFloat(deriveSeed(seed, 'stall', id));
  /** The households where one of `ware`'s trades lives, the likeliest trade first, not yet keeping a stall. */
  const housesFor = (ware: WareDef) => [...houses].filter(([h, ps]) => !taken.has(h) && ps.some((p) => ware.trades.some((x) => p.tags.includes(x))))
    .sort(([a, pa], [b, pb]) => rank(ware, pa) - rank(ware, pb) || tie(a) - tie(b)).map(([h]) => h);
  const keeperOf = (household: string, ware: WareDef): string | null => {
    const ps = (houses.get(household) ?? []).filter((p) => !keeping.has(p.id)).sort((a, b) => fit(a, ware) - fit(b, ware) || tie(a.id) - tie(b.id));
    return ps[0]?.id ?? null;
  };
  const out: Dealt[] = [];
  const give = (stall: Thing, ware: WareDef, household: string): boolean => {
    const keeper = keeperOf(household, ware);
    if (!keeper) return false;
    keeping.add(keeper); taken.add(household); count.set(ware.id, (count.get(ware.id) ?? 0) + 1);
    out.push({ stall: stall.id, ware: ware.id, keeper });
    return true;
  };
  const sorted = [...stalls].sort((a, b) => (a.id < b.id ? -1 : 1));
  const onMarket = sorted.filter((s) => s.state.on !== 'fishstall'), onQuay = sorted.filter((s) => s.state.on === 'fishstall');
  const trader = market.wares.find((w) => w.anyone && w.on !== 'fishstall');
  const kinds = market.wares.filter((w) => w !== trader && (w.on ?? 'stall') === 'stall');
  for (const [i, stall] of onMarket.entries()) {
    if (i === 0 && trader) {
      // (Else any household with two or more to spare: one keeps the stall while the rest keep the house.)
      const h = housesFor(trader)[0] ?? [...houses].filter(([x, ps]) => !taken.has(x) && ps.length >= 2).sort(([a], [b]) => tie(a) - tie(b))[0]?.[0];
      if (h !== undefined && give(stall, trader, h)) continue;
    }
    // The first kind that has fewest stalls yet and a household to keep it (a second of a kind once every kind that can be had has one).
    next: for (let round = 0; round < MOST_ALIKE; round++) {
      for (const ware of kinds) {
        if ((count.get(ware.id) ?? 0) !== round) continue;
        const h = housesFor(ware)[0];
        if (h !== undefined && give(stall, ware, h)) break next;
      }
    }
  }
  const fish = market.wares.find((w) => w.on === 'fishstall');
  if (fish) for (const stall of onQuay) { const h = housesFor(fish)[0]; if (h !== undefined) give(stall, fish, h); }
  return out;
}

/** How likely a household keeps `ware`: by the first of its trades any of them follows. */
function rank(ware: WareDef, ps: readonly Stallholder[]): number {
  const i = ware.trades.findIndex((x) => ps.some((p) => p.tags.includes(x)));
  return i < 0 ? ware.trades.length : i;
}

/** The game day of game minute `t`. */
export const dayOf = (t: number): number => Math.floor(t / 1440);

/** One kind of thing on a stall today: how many were set out, how many are left. */
export interface Lot {
  readonly item: string;
  readonly count: number;
  readonly left: number;
}

const SOLD = (item: string) => `sold:${item}`;

/** What stall `t` has out on day `day` (all of it, the morning of a new day). */
export function lotsOf(t: Thing, ware: WareDef, day: number): Lot[] {
  const today = t.state.day === day;
  return ware.sells.map((s) => ({ item: s.item, count: s.count, left: Math.max(0, s.count - (today ? Number(t.state[SOLD(s.item)] ?? 0) : 0)) }));
}

/** How much of what stall `t` set out on day `day` is left (0..1): what is drawn on its counter. */
export function leftShare(t: Thing, ware: WareDef, day: number): number {
  const lots = lotsOf(t, ware, day), all = lots.reduce((a, l) => a + l.count, 0);
  return all ? lots.reduce((a, l) => a + l.left, 0) / all : 0;
}

/** The copper stall `t`'s keeper still has to buy with on day `day`. */
export function purseOf(t: Thing, ware: WareDef, day: number): number {
  return Math.max(0, ware.purse - (t.state.day === day ? Number(t.state.paid ?? 0) : 0));
}

/** The stall's state for day `day`: a new day's starts afresh (all set out again, the purse full). */
function today(things: Things, t: Thing, day: number): void {
  if (t.state.day === day) return;
  const fresh: Record<string, Value> = { day, paid: 0 };
  for (const k of Object.keys(t.state)) if (k.startsWith('sold:')) fresh[k] = 0;
  things.setState(t.id, fresh);
}

/** One of `item` goes from stall `t` on day `day` (false: none left). */
export function sellOne(things: Things, t: Thing, ware: WareDef, item: string, day: number): boolean {
  const lot = lotsOf(t, ware, day).find((l) => l.item === item);
  if (!lot || lot.left <= 0) return false;
  today(things, t, day);
  things.setState(t.id, { [SOLD(item)]: Number(t.state[SOLD(item)] ?? 0) + 1 });
  return true;
}

/** The keeper of stall `t` pays out `copper` on day `day` (false: they have not got it). */
export function payOut(things: Things, t: Thing, ware: WareDef, copper: number, day: number): boolean {
  if (copper > purseOf(t, ware, day)) return false;
  today(things, t, day);
  things.setState(t.id, { paid: Number(t.state.paid ?? 0) + copper });
  return true;
}

/**
 * Are the stalls' wares set out at game minute `t`: from a little before the market opens till its keepers have packed
 * up after it shuts, not on the seventh day (what the counters show; who stands at them is the keepers' own day).
 */
export function waresOut(t: number): boolean {
  const h = ((t / 60) % 24 + 24) % 24;
  return dayOf(t) % 7 !== 6 && h >= MARKET_HOURS[0] - 0.5 && h < MARKET_HOURS[1] + 1.25;
}
