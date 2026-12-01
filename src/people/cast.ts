/**
 * The people of a settlement (plan 3c): its hand-made inhabitants (the setting's `inhabitants`, at home there), and
 * for every other house that has a household in the settlement's plan, people made from that house, the
 * settlement's trades and the seed, in the same form and to the same standard (the setting's `cast` holds the words):
 * a name, the household (a head who keeps the house's trade or lives by one that fits the place, spouse, grown
 * children, an old parent, an apprentice), each one's nature, kin, neighbours and friends, their own hours, and a
 * voice of their own. No two in a settlement share a name, a manner, an oath or their kind of day kept at the same
 * hour.
 *
 * Laid out once from the seed (A2): the same people in every game of one world, whoever looks. Pure.
 */
import { Rng, deriveSeed } from '@futuremagic/core';
import { rollTraits, type Traits } from '@futuremagic/mind';
import type { TownBuilding, TownPlan } from '@futuremagic/settlement';
import { SAY_WHEN, type CastDef, type InhabitantDef, type SayWhen, type Temper, type TradeDef, type VoiceDef } from '../setting/contract';
import { homeBuilding } from '../world/places';
import { cap } from '../game/words';

export interface Settled {
  /** The settlement's layout id ('town:start', 'village:0'). */
  readonly id: string;
  readonly plan: TownPlan;
}

type Known = InhabitantDef['knows'][number];
type Role = 'head' | 'spouse' | 'child' | 'parent' | 'sibling' | 'helper';

/** Kinds of life whose work the whole household shares (the farm, the boat, the oven, the alehouse). */
const FAMILY_DAYS: ReadonlySet<string> = new Set(['farmer', 'fisher', 'baker', 'alewife', 'washer', 'herder']);
/** The most people one house holds here, whatever the plan reckons. */
const MOST = 5;

/** A temperament from a person's nature: what colours their manner. */
export function temperOf(t: { readonly extraversion?: number; readonly agreeableness?: number; readonly neuroticism?: number }): Temper {
  const e = t.extraversion ?? 0.5, a = t.agreeableness ?? 0.5, n = t.neuroticism ?? 0.5;
  if (n > 0.64) return 'fretful';
  if (e > 0.6) return a > 0.58 ? 'merry' : a < 0.42 ? 'brash' : 'warm';
  if (e < 0.4) return a < 0.42 ? 'gruff' : n > 0.5 ? 'shy' : 'calm';
  return a > 0.6 ? 'warm' : a < 0.36 ? 'gruff' : 'calm';
}

/** What kind of place it is, for what its plain homes live by: 'town', 'village' or 'hamlet', and 'harbour' by the sea. */
export function placeKinds(plan: TownPlan): string[] {
  const stands = (kind: string, trade?: string) => plan.buildings.some((b) => b.kind === kind && (trade === undefined || b.trade === trade));
  const size = stands('hall', 'reeve') ? 'town' : stands('temple') || stands('inn') ? 'village' : 'hamlet';
  return stands('hall', 'harbourmaster') || stands('workshop', 'fisher') ? [size, 'harbour'] : [size];
}

/** "the weaver" -> "the weaver's girl". */
const of = (title: string, who: string) => `${title}'s ${who}`;
const KIN: Readonly<Record<Exclude<Role, 'head' | 'helper'>, { man: string; woman: string }>> = {
  spouse: { man: 'husband', woman: 'wife' }, child: { man: 'son', woman: 'daughter' }, parent: { man: 'father', woman: 'mother' }, sibling: { man: 'brother', woman: 'sister' },
};
/** The ties one has to another of the household (by the other's role as seen from the head). */
function kinTies(me: Role, other: Role, otherSex: 'man' | 'woman'): string[] {
  const word = (r: keyof typeof KIN) => KIN[r][otherSex];
  const pair = `${me}>${other}`;
  const t: Readonly<Record<string, string>> = {
    'head>spouse': word('spouse'), 'spouse>head': word('spouse'), 'head>child': word('child'), 'spouse>child': word('child'), 'child>head': word('parent'),
    'child>spouse': word('parent'), 'head>parent': word('parent'), 'parent>head': word('child'), 'parent>child': otherSex === 'man' ? 'grandson' : 'granddaughter',
    'child>parent': otherSex === 'man' ? 'grandfather' : 'grandmother', 'child>child': word('sibling'), 'head>sibling': word('sibling'), 'sibling>head': word('sibling'),
    'parent>spouse': otherSex === 'man' ? 'son-in-law' : 'daughter-in-law', 'spouse>parent': otherSex === 'man' ? 'father-in-law' : 'mother-in-law',
  };
  if (me === 'helper' || other === 'helper') return [me === 'helper' ? (other === 'head' ? 'master' : 'household') : 'apprentice', 'household'];
  return t[pair] ? [t[pair], 'kin', 'household'] : ['kin', 'household'];
}

interface Member {
  readonly def: InhabitantDef;
  readonly role: Role;
  readonly sex: 'man' | 'woman';
  readonly age: number;
  /** Follows the house's trade. */
  readonly works: boolean;
}
type Words = NonNullable<CastDef['ties']>;
/** Whom one talks of first, given the chance: what is dearest or nearest the bone. */
const TALKED_OF: readonly (keyof Words)[] = ['sweetheart', 'kinAway', 'supplier', 'customer', 'friend', 'rival', 'kin', 'neighbour'];

/** The settlement's people: its hand-made inhabitants, then everyone else, made from its houses. */
export function castOf(seed: number, town: Settled, setting: { readonly inhabitants?: readonly InhabitantDef[]; readonly cast?: CastDef }): InhabitantDef[] {
  const plan = town.plan;
  const hand = (setting.inhabitants ?? []).filter((d) => d.home.town === town.id && homeBuilding(plan, d.home));
  const kit = setting.cast;
  if (!kit) return [...hand];
  const rng = new Rng(deriveSeed(seed, 'cast', town.id));
  const claimed = new Map<number, InhabitantDef[]>();
  for (const d of hand) {
    const b = homeBuilding(plan, d.home)!;
    claimed.set(b.id, [...(claimed.get(b.id) ?? []), d]);
  }

  // What is taken in this settlement: names, manners, oaths and sayings, a kind of day at an hour.
  const names = new Set(hand.map((d) => d.name));
  const manners = new Set(hand.map((d) => d.voice?.manner ?? ''));
  const sayings = new Set(hand.flatMap((d) => d.voice?.sayings ?? []));
  const hours = new Set(hand.map((d) => `${d.day}@${d.keeps ?? 0}`));
  /** The first of `list` (in a seeded order) not taken yet; any of them when all are. */
  const untaken = <T>(r: Rng, list: readonly T[], taken: Set<T>): T => {
    const left = list.filter((x) => !taken.has(x));
    const v = r.pick(left.length ? left : list);
    taken.add(v);
    return v;
  };

  const kinds = placeKinds(plan);
  const homes = kinds.flatMap((k) => kit.homes[k] ?? []);
  const nth = new Map<string, number>();
  const households: { b: TownBuilding; trade: TradeDef; members: Member[] }[] = [];
  /** Lines about one's work taken in this settlement. */
  const said = new Set<string>();

  for (const b of plan.buildings) {
    const key = `${b.kind}:${b.trade}`;
    const count = nth.get(key) ?? 0;
    nth.set(key, count + 1);
    if (claimed.has(b.id) || b.household <= 0) continue;
    const r = rng.fork('house', b.id);
    const plain = b.kind === 'house' || b.kind === 'cottage';
    const tradeId = kit.buildings[key] ?? kit.buildings[b.kind] ?? (plain && homes.length ? r.weighted(homes, ([, w]) => w)[0] : undefined);
    const trade = tradeId ? kit.trades[tradeId] : undefined;
    if (!trade) continue;
    const home = { town: town.id, building: b.kind, trade: b.trade, nth: count };
    const old = trade.day === 'elder';
    const size = Math.min(MOST, old ? Math.min(2, b.household) : b.household);
    const headSex: 'man' | 'woman' = trade.sex ?? (r.chance(0.5) ? 'man' : 'woman');
    const headAge = old ? r.int(66, 80) : size >= 3 ? r.int(40, 58) : r.int(22, 50);
    const roles: { role: Role; sex: 'man' | 'woman'; age: number }[] = [{ role: 'head', sex: headSex, age: headAge }];
    const opposite = (s: 'man' | 'woman') => (s === 'man' ? 'woman' : 'man');
    for (let i = 1; i < size; i++) {
      if (i === 1 && r.chance(0.8)) { roles.push({ role: 'spouse', sex: opposite(headSex), age: Math.max(18, headAge + r.int(-6, 4)) }); continue; }
      if (trade.helper && !plain && !roles.some((x) => x.role === 'helper') && r.chance(0.5)) { roles.push({ role: 'helper', sex: trade.sex ?? (r.chance(0.6) ? 'man' : 'woman'), age: r.int(18, 23) }); continue; }
      if (!roles.some((x) => x.role === 'parent') && headAge < 56 && r.chance(0.25)) { roles.push({ role: 'parent', sex: r.chance(0.65) ? 'woman' : 'man', age: Math.min(86, headAge + r.int(24, 30)) }); continue; }
      if (headAge >= 39) roles.push({ role: 'child', sex: r.chance(0.5) ? 'man' : 'woman', age: Math.max(18, headAge - r.int(20, 28)) });
      else roles.push({ role: 'sibling', sex: r.chance(0.5) ? 'man' : 'woman', age: Math.max(18, headAge + r.int(-6, 6)) });
    }
    // The household keeps the same hours, more or less: each one a little earlier or later than the head.
    const base = r.int(-12, 12) * 5;
    const members: Member[] = roles.map((m, i) => {
      const id = `${town.id}/${b.id}/${i}`;
      const pr = r.fork('person', i);
      const works = m.role === 'head' || m.role === 'helper' || ((m.role === 'spouse' || m.role === 'child') && FAMILY_DAYS.has(trade.day) && (!trade.sex || trade.sex === m.sex))
        || (m.role === 'child' && pr.chance(0.4) && (!trade.sex || trade.sex === m.sex));
      const day = m.role === 'parent' ? 'elder' : works ? trade.day : 'household';
      let keeps = base + (m.role === 'head' ? 0 : pr.int(-6, 6) * 5);
      while (hours.has(`${day}@${keeps}`)) keeps += 5;
      hours.add(`${day}@${keeps}`);
      const known = m.role === 'head' ? trade.title : m.role === 'helper' ? of(trade.title, trade.helper!) : of(trade.title, KIN[m.role][m.sex]);
      const band = m.age >= 70 ? 'elder' : m.age >= 55 ? 'old' : m.age < 26 ? 'young' : 'adult';
      const build = pr.chance(0.2) ? ['stout'] : pr.chance(0.2) ? ['thin'] : [];
      const tags = [...(works ? trade.tags : []), ...(m.role === 'helper' ? ['servant'] : []), m.sex, band, ...build].filter((t, k, a) => a.indexOf(t) === k);
      const traits = rollTraits(deriveSeed(seed, 'cast', town.id), id, works ? trade.lean ?? {} : {});
      const def: InhabitantDef = {
        id, name: untaken(pr, kit.names[m.sex], names), known, home, tags, day, ...(keeps ? { keeps } : {}),
        traits: round(traits), knows: [],
        voice: voiceOf(pr, kit, works ? trade : kit.trades[day === 'elder' ? 'elder' : 'household'] ?? trade, traits, m, manners, sayings, said, untaken),
      };
      return { def, role: m.role, sex: m.sex, age: m.age, works };
    });
    households.push({ b, trade, members });
  }

  // Who knows whom: the household, the two nearest houses, the settlement's keepers (inn, temple, smithy, hall), a friend, maybe a rival.
  const knows = new Map<string, Known[]>();
  /** Know someone, or know them more: a second tie joins the first, and the stronger one sets how they feel. */
  const know = (a: string, k: Known) => {
    const l = knows.get(a) ?? [];
    const i = l.findIndex((x) => x.other === k.other);
    if (i < 0) l.push(k);
    else if (k.ties.some((t) => !l[i].ties.includes(t))) {
      const ties = [...l[i].ties, ...k.ties.filter((t) => !l[i].ties.includes(t))];
      l[i] = k.ties.some((t) => !WEAK.has(t)) ? { ...k, ties } : { ...l[i], ties };
    }
    knows.set(a, l);
  };
  const madeIds = new Set(households.flatMap((h) => h.members.map((m) => m.def.id)));
  /** A tie both ways: the other knows it too, if they are made here. */
  const both = (a: string, b: string, k: Omit<Known, 'other'>, back: Omit<Known, 'other'> = k) => {
    know(a, { other: b, ...k });
    if (madeIds.has(b)) know(b, { other: a, ...back });
  };
  /** What passes between buyer and seller ('buyer>seller': goods). */
  const deals = new Map<string, string>();
  const rr = rng.fork('ties');
  const v = (lo: number, hi: number) => Math.round(rr.range(lo, hi) * 100) / 100;
  for (const { members } of households) {
    for (const a of members) for (const b of members) {
      if (a === b) continue;
      const kin = a.role !== 'helper' && b.role !== 'helper';
      know(a.def.id, { other: b.def.id, ties: kinTies(a.role, b.role, b.sex), liking: kin ? v(0.4, 0.95) : v(0.1, 0.6), trust: kin ? v(0.5, 0.95) : v(0.3, 0.7), respect: v(0.2, 0.8), familiarity: 1 });
    }
  }
  const door = (b: TownBuilding) => b.door;
  const houses = [...households.map((h) => ({ b: h.b, ids: h.members.map((m) => m.def.id) })), ...[...claimed].map(([id, ds]) => ({ b: plan.buildings[id], ids: ds.map((d) => d.id) }))];
  const KEEPERS: ReadonlySet<string> = new Set(['inn', 'temple', 'smithy', 'hall', 'mill']);
  const keepers = houses.filter((h) => h.b && KEEPERS.has(h.b.kind)).map((h) => h.ids[0]);
  const everyone = houses.flatMap((h) => h.ids);
  // Friends are mostly of an age.
  const agedOf = new Map([...hand, ...households.flatMap((h) => h.members.map((m) => m.def))].map((d) => [d.id, BANDS.find((x) => d.tags.includes(x))]));
  for (const { b, members } of households) {
    const near = houses.filter((h) => h.b && h.b !== b).sort((p, q) => dist(door(p.b), door(b)) - dist(door(q.b), door(b)) || p.b.id - q.b.id).slice(0, 2);
    for (const m of members) {
      for (const h of near) for (const id of h.ids) know(m.def.id, { other: id, ties: ['neighbour'], liking: v(-0.2, 0.6), trust: v(0.1, 0.6), respect: v(0.1, 0.6), familiarity: 0.75 });
      for (const id of keepers) if (id !== m.def.id) know(m.def.id, { other: id, ties: ['known'], liking: v(0, 0.5), trust: v(0.2, 0.6), respect: v(0.3, 0.7), familiarity: 0.5 });
      const mine = new Set(members.map((x) => x.def.id));
      // Friendship and rivalry go both ways (with those made here; the hand-made know whom they know).
      if (rr.chance(0.6)) {
        const band = BANDS.find((x) => m.def.tags.includes(x));
        const peers = everyone.filter((id) => !mine.has(id) && agedOf.get(id) === band);
        const f = rr.pick(peers.length ? peers : everyone);
        if (!mine.has(f)) { both(m.def.id, f, { ties: ['friend'], liking: v(0.5, 0.9), trust: v(0.4, 0.85), respect: v(0.3, 0.7), familiarity: 0.85 }); }
      }
      if (rr.chance(0.15)) {
        const f = rr.pick(everyone);
        if (!mine.has(f)) { both(m.def.id, f, { ties: ['rival'], liking: v(-0.7, -0.3), trust: v(-0.6, -0.1), respect: v(-0.3, 0.4), familiarity: 0.8 }); }
      }
    }
  }
  bonds(rng.fork('bonds'), households, hand, know, both, v, deals);
  const made = households.flatMap((h) => h.members.map((m) => ({ ...m.def, knows: knows.get(m.def.id) ?? [] })));
  if (!kit.ties) return [...hand, ...made];
  const byId = new Map([...hand, ...made].map((d) => [d.id, d]));
  const wed = new Set(households.flatMap((h) => h.members.filter((m) => m.role === 'spouse').map((m) => m.def.id)));
  const titleOf = new Map(households.flatMap((h) => h.members.map((m) => [m.def.id, h.trade.title] as const)));
  const sexOf = (d: InhabitantDef): 'man' | 'woman' => (d.tags.includes('woman') ? 'woman' : 'man');
  const told = rng.fork('told');
  return [...hand, ...made.map((d) => {
    const r = told.fork(d.id);
    const mine = d.knows.map((k) => ({ k, words: wordsFor(k, byId, wed) })).filter((x) => x.words !== null);
    const topics: { name: string; why: string[] }[] = [];
    const says: Partial<Record<SayWhen, string[]>> = {};
    for (const kind of TALKED_OF) {
      if (topics.length >= 2) break;
      const of = mine.filter((x) => x.words === kind);
      if (!of.length || (kind === 'neighbour' && topics.length)) continue;
      const { k } = r.pick(of);
      const other = byId.get(k.other)!;
      const slots: Record<string, string> = {
        name: other.name, title: kind === 'kinAway' ? titleOf.get(other.id) ?? other.known : other.known, kin: k.ties[0], goods: deals.get(`${d.id}>${other.id}`) ?? deals.get(`${other.id}>${d.id}`) ?? '',
        ...PRONOUNS[sexOf(other)],
      };
      const w = kit.ties![kind];
      const why = fitted(w.why, slots);
      if (!why.length) continue;
      topics.push({ name: other.name, why: r.sample(why, Math.min(2, why.length)) });
      for (const when of momentsOf(w.says)) {
        const fit = fitted(w.says![when]!, slots);
        if (fit.length) says[when] = [...(says[when] ?? []), r.pick(fit)];
      }
    }
    const voice = d.voice!;
    const own = voice.topics.slice(0, 1), common = voice.topics.slice(1);
    const merged = { ...voice.says } as Partial<Record<SayWhen, readonly string[]>>;
    for (const when of momentsOf(says)) merged[when] = [...(merged[when] ?? []), ...says[when]!];
    return { ...d, voice: { ...voice, topics: [...own, ...topics, ...common], says: merged } };
  })];
}

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Ties that do not change how one feels about someone known already. */
const WEAK: ReadonlySet<string> = new Set(['neighbour', 'known', 'supplier', 'customer']);
/** The moments a set of lines has words for. */
const momentsOf = (says: Partial<Readonly<Record<SayWhen, readonly string[]>>> | undefined): SayWhen[] => SAY_WHEN.filter((w) => says?.[w] !== undefined);
const BANDS = ['young', 'adult', 'old', 'elder'] as const;
const PRONOUNS = { man: { he: 'he', him: 'him', his: 'his', himself: 'himself' }, woman: { he: 'she', him: 'her', his: 'her', himself: 'herself' } } as const;
/** Lines with their `[slot]`s filled (capitalised where the slot is written so); lines with a slot it has no word for are left out. */
function fitted(lines: readonly string[], slots: Readonly<Record<string, string>>): string[] {
  return lines.flatMap((l) => {
    let ok = true;
    const out = l.replace(/\[(\w+)\]/g, (_, k: string) => {
      const w = slots[k.toLowerCase()];
      if (!w) ok = false;
      return w && k[0] !== k[0].toLowerCase() ? cap(w) : w ?? '';
    });
    return ok ? [out] : [];
  });
}

/** Which of the setting's tie words fit what `k.other` is to one: kin at home or married out (`wed`: spouses here), a deal, a friend... */
function wordsFor(k: Known, byId: ReadonlyMap<string, InhabitantDef>, wed: ReadonlySet<string>): keyof Words | null {
  const other = byId.get(k.other);
  if (!other) return null;
  const t = k.ties;
  if (t.includes('sweetheart')) return 'sweetheart';
  if (t.includes('kin')) return !t.includes('household') && wed.has(other.id) ? 'kinAway' : 'kin';
  for (const w of ['supplier', 'customer', 'friend', 'rival', 'neighbour'] as const) if (t.includes(w)) return w;
  return null;
}

/**
 * Ties beyond the house and the street (P8): a son or daughter married into another house here, whom one's trade buys
 * from (the nearest who sells it), young sweethearts. All from the seed, like the rest.
 */
function bonds(
  r: Rng, households: readonly { b: TownBuilding; trade: TradeDef; members: readonly Member[] }[], hand: readonly InhabitantDef[],
  know: (a: string, k: Known) => void, both: (a: string, b: string, k: Omit<Known, 'other'>, back?: Omit<Known, 'other'>) => void,
  v: (lo: number, hi: number) => number, deals: Map<string, string>,
): void {
  const kin = (ties: string[]) => ({ ties: [...ties, 'kin'], liking: v(0.4, 0.9), trust: v(0.5, 0.9), respect: v(0.3, 0.8), familiarity: 0.9 });
  // Married into another house: the spouse is a child of a head here old enough to be their parent.
  for (const h of households) for (const s of h.members) {
    if (s.role !== 'spouse' || !r.chance(0.5)) continue;
    const from = households.filter((o) => o !== h && o.members[0].role === 'head' && o.members[0].age - s.age >= 18 && o.members[0].age - s.age <= 40);
    if (!from.length) continue;
    const o = r.pick(from);
    const p = o.members[0];
    both(s.def.id, p.def.id, kin([KIN.parent[p.sex]]), kin([KIN.child[s.sex]]));
    for (const c of o.members) if (c.role === 'child') both(s.def.id, c.def.id, kin([KIN.sibling[c.sex]]), kin([KIN.sibling[s.sex]]));
  }
  // Whom the trade buys from: the nearest who follows the selling trade, made here or by hand.
  const sellers = [
    ...households.flatMap((h) => h.members.filter((m) => m.works).map((m) => ({ id: m.def.id, tags: m.def.tags, door: h.b.door, head: m.role === 'head' }))),
    ...hand.map((d) => ({ id: d.id, tags: d.tags, door: null as readonly number[] | null, head: true })),
  ];
  for (const h of households) {
    const head = h.members[0];
    for (const buy of h.trade.buys ?? []) {
      if (!head.works) continue;
      const of = sellers.filter((s) => s.head && s.tags.includes(buy.from) && !h.members.some((m) => m.def.id === s.id))
        .sort((a, b) => (a.door ? dist(a.door, h.b.door) : 1e6) - (b.door ? dist(b.door, h.b.door) : 1e6) || (a.id < b.id ? -1 : 1));
      if (!of.length) continue;
      deals.set(`${head.def.id}>${of[0].id}`, buy.goods);
      both(head.def.id, of[0].id, { ties: ['supplier'], liking: v(0, 0.6), trust: v(0.3, 0.8), respect: v(0.4, 0.8), familiarity: 0.7 }, { ties: ['customer'], liking: v(0, 0.6), trust: v(0.3, 0.7), respect: v(0.2, 0.6), familiarity: 0.7 });
    }
  }
  // Young sweethearts: unwed, of different houses, a few in each settlement.
  const young = r.shuffle(households.flatMap((h) => h.members.filter((m) => m.age < 27 && (m.role === 'child' || m.role === 'sibling' || m.role === 'helper')).map((m) => ({ m, h }))));
  const taken = new Set<string>();
  for (const a of young) {
    if (taken.has(a.m.def.id) || !r.chance(0.35)) continue;
    const b = young.find((x) => x.h !== a.h && x.m.sex !== a.m.sex && !taken.has(x.m.def.id));
    if (!b) continue;
    taken.add(a.m.def.id).add(b.m.def.id);
    const k = () => ({ ties: ['sweetheart'], liking: v(0.75, 0.98), trust: v(0.5, 0.9), respect: v(0.4, 0.8), familiarity: 0.9 });
    know(a.m.def.id, { other: b.m.def.id, ...k() });
    know(b.m.def.id, { other: a.m.def.id, ...k() });
  }
}
const round = (t: Traits) => ({
  openness: Math.round(t.openness * 100) / 100, conscientiousness: Math.round(t.conscientiousness * 100) / 100, extraversion: Math.round(t.extraversion * 100) / 100,
  agreeableness: Math.round(t.agreeableness * 100) / 100, neuroticism: Math.round(t.neuroticism * 100) / 100,
});

/** A made person's voice: pitch and pace from who they are, a manner of their own, an oath and their trade's words. */
function voiceOf(
  r: Rng, kit: CastDef, trade: TradeDef, t: Traits, m: { sex: 'man' | 'woman'; age: number }, manners: Set<string>, sayings: Set<string>, said: Set<string>,
  untaken: <T>(r: Rng, list: readonly T[], taken: Set<T>) => T,
): VoiceDef {
  const temper = temperOf(t);
  const pitch: VoiceDef['pitch'] = m.sex === 'man' ? (r.chance(0.5) ? 'low' : r.chance(0.92) ? 'middle' : 'high') : (r.chance(0.55) ? 'middle' : r.chance(0.92) ? 'high' : 'low');
  const pace: VoiceDef['pace'] = t.extraversion > 0.62 || t.neuroticism > 0.7 ? 'quick' : t.extraversion < 0.38 || m.age >= 70 ? 'slow' : 'even';
  let manner = '';
  for (let i = 0; i < 40 && (!manner || manners.has(manner)); i++) manner = `${r.pick(kit.manner.tone[temper])}; ${r.pick(kit.manner.habit)}; ${r.pick(kit.manner.quirk)}`;
  manners.add(manner);
  const oaths = kit.oaths.forms.flatMap((f) => kit.oaths.by.map((b) => f.replace('{by}', b)));
  const own = [untaken(r, oaths, sayings), untaken(r, trade.sayings, sayings), untaken(r, kit.sayings, sayings)].filter((s, i, a) => a.indexOf(s) === i);
  const says: Partial<Record<SayWhen, readonly string[]>> = {};
  for (const when of momentsOf(trade.says)) {
    const lines = trade.says[when] ?? [];
    says[when] = r.sample(lines, Math.min(lines.length, r.int(1, 2)));
  }
  // A line or two of their own about their work for some moments, none said by another here while others are left.
  for (const when of momentsOf(kit.work)) {
    const fit = fitted(kit.work![when]!, { work: trade.at ?? '' });
    if (!fit.length) continue;
    says[when] = [...(says[when] ?? []), untaken(r, fit, said)];
  }
  const topics = [r.pick(trade.topics), r.pick(kit.topics)].filter((x, i, a) => a.indexOf(x) === i);
  return { pitch, pace, manner, sayings: own, topics, says };
}
