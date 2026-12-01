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
import type { CastDef, InhabitantDef, SayWhen, Temper, TradeDef, VoiceDef } from '../setting/contract';
import { homeBuilding } from '../world/places';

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
}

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
  const households: { b: TownBuilding; members: Member[] }[] = [];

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
        voice: voiceOf(pr, kit, works ? trade : kit.trades[day === 'elder' ? 'elder' : 'household'] ?? trade, traits, m, manners, sayings, untaken),
      };
      return { def, role: m.role, sex: m.sex };
    });
    households.push({ b, members });
  }

  // Who knows whom: the household, the two nearest houses, the settlement's keepers (inn, temple, smithy, hall), a friend, maybe a rival.
  const knows = new Map<string, Known[]>();
  const know = (a: string, k: Known) => { const l = knows.get(a) ?? []; if (!l.some((x) => x.other === k.other)) l.push(k); knows.set(a, l); };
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
  for (const { b, members } of households) {
    const near = houses.filter((h) => h.b && h.b !== b).sort((p, q) => dist(door(p.b), door(b)) - dist(door(q.b), door(b)) || p.b.id - q.b.id).slice(0, 2);
    for (const m of members) {
      for (const h of near) for (const id of h.ids) know(m.def.id, { other: id, ties: ['neighbour'], liking: v(-0.2, 0.6), trust: v(0.1, 0.6), respect: v(0.1, 0.6), familiarity: 0.75 });
      for (const id of keepers) if (id !== m.def.id) know(m.def.id, { other: id, ties: ['known'], liking: v(0, 0.5), trust: v(0.2, 0.6), respect: v(0.3, 0.7), familiarity: 0.5 });
      const mine = new Set(members.map((x) => x.def.id));
      if (rr.chance(0.6)) {
        const f = rr.pick(everyone);
        if (!mine.has(f)) { know(m.def.id, { other: f, ties: ['friend'], liking: v(0.5, 0.9), trust: v(0.4, 0.85), respect: v(0.3, 0.7), familiarity: 0.85 }); }
      }
      if (rr.chance(0.15)) {
        const f = rr.pick(everyone);
        if (!mine.has(f)) { know(m.def.id, { other: f, ties: ['rival'], liking: v(-0.7, -0.3), trust: v(-0.6, -0.1), respect: v(-0.3, 0.4), familiarity: 0.8 }); }
      }
    }
  }
  const made = households.flatMap((h) => h.members.map((m) => ({ ...m.def, knows: knows.get(m.def.id) ?? [] })));
  return [...hand, ...made];
}

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const round = (t: Traits) => ({
  openness: Math.round(t.openness * 100) / 100, conscientiousness: Math.round(t.conscientiousness * 100) / 100, extraversion: Math.round(t.extraversion * 100) / 100,
  agreeableness: Math.round(t.agreeableness * 100) / 100, neuroticism: Math.round(t.neuroticism * 100) / 100,
});

/** A made person's voice: pitch and pace from who they are, a manner of their own, an oath and their trade's words. */
function voiceOf(
  r: Rng, kit: CastDef, trade: TradeDef, t: Traits, m: { sex: 'man' | 'woman'; age: number }, manners: Set<string>, sayings: Set<string>,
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
  for (const when of Object.keys(trade.says) as SayWhen[]) {
    const lines = trade.says[when] ?? [];
    says[when] = r.sample(lines, Math.min(lines.length, r.int(1, 2)));
  }
  const topics = [r.pick(trade.topics), r.pick(kit.topics)].filter((x, i, a) => a.indexOf(x) === i);
  return { pitch, pace, manner, sayings: own, topics, says };
}
