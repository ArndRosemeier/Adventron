/**
 * What Adventron's people set out to do about their troubles (plan 4d, gate 3): goals that form from what they believe
 * has gone wrong, weighed by who they are, and carried out as plans over what they know. In @futuremagic/aims' terms:
 * the society reads each person's concerns from their beliefs and relations (`concernsOf`), these goals are the ways of
 * coping with each kind, and `GOAL_DOMAIN` is how each is done.
 *
 * The research behind it (adventron/reports/Believable NPC behaviour.md; the aims README): a trouble is appraised for
 * how much it bears on the person (whom it touches, how dear they are: OCC's goal relevance, the relations' ties and
 * liking) and coped with in one of the ways people do (Lazarus & Folkman): act on it oneself, seek others' help, or
 * let it be and get on with the day. Which one is utility over their nature and their beliefs (Dave Mark's IAUS):
 * the bold go, the cautious ask, the kind stand by a friend who asked, nobody goes against foes they think hopeless,
 * and anyone can be talked out of it. How is an HTN plan over their beliefs (SHOP, as Guerrilla ships it): find out
 * where first, take up something to fight with, look where that kind of foe was seen, and ask around when nothing is
 * known; a step that fails sends them back to their beliefs to plan again.
 *
 * Nothing here names a person or a story. The smith whose daughter is taken (the plan's example) is only one case of
 * these rules, which hold for everyone, and nothing is placed for anyone: the troubles are the world's (A2). Pure.
 */
import { consider, curves, inputs, type Beliefs, type Concern, type Domain, type GoalSpec, type Method } from '@futuremagic/aims';

/** How much someone must matter to a person before their trouble becomes theirs (a neighbour's child may; a stranger not). */
export const CARE_AT = 0.3;

/** How much someone must matter before one goes to bring word of their trouble to their house. */
export const WORD_AT = 0.15;

/** How long being talked out of something holds (minutes): a day, then the trouble may move them again. */
export const TALKED_OUT_FOR = 1440;

/** How dear `other` is to a person, 0..1, from what binds them: kin and household most, then liking and how well they know them. */
export function careFor(rel: { readonly ties: readonly string[]; readonly liking: number; readonly familiarity: number } | null): number {
  if (!rel) return 0;
  if (rel.ties.includes('kin')) return Math.min(1, 0.85 + 0.15 * Math.max(0, rel.liking));
  const base = Math.max(0, rel.liking) * 0.75 + rel.familiarity * 0.25;
  return Math.min(1, rel.ties.includes('household') ? Math.max(base, 0.6) : base);
}

/** A goal forms only while they are not talked out of it, by daylight or not (setting out at night is for the desperate). */
const notTalkedOut = consider('not talked out of it', inputs.concern('persuaded'), curves.no);
const howDear = consider('how dear', inputs.concern(), { kind: 'linear', slope: 1, offset: 0 });
/** Foes they believe too many for them make going hopeless; the bold read the same foes as less. */
const notHopeless = consider('not hopeless', inputs.concern('threat'), { kind: 'linear', slope: -0.7, offset: 1 });
/** By daylight: looking along the lanes, knocking at a door. */
const byDay = [consider('after seven', inputs.hour(), { kind: 'step', at: 7 }), consider('before eight', inputs.hour(), { kind: 'step', at: 20, invert: true })];
const notYet = (key: string, name: string) => consider(name, inputs.concern(key), curves.no);
/** Fit to go: grown, not a child. */
const able = consider('able to go', inputs.belief('able'), curves.yes);

export const GOALS: readonly GoalSpec[] = [
  {
    // Go after them oneself (with anyone who stands by them).
    id: 'go_after', on: 'taken', task: 'go_after', priority: 3, weight: 3, commitment: 0.8, retry: 1440, replans: 4,
    leans: { boldness: 1.5, caution: -1.2, kindness: 0.3 },
    considerations: [howDear, notTalkedOut, notHopeless, able,
      consider('others gone already', inputs.concern('helped'), { kind: 'linear', slope: -0.5, offset: 1 }),
      // Having asked and been answered by nobody, waiting is harder to bear each day.
      consider('waited long enough', inputs.concern('waited'), { kind: 'linear', slope: 0.5, offset: 0.5 }),
    ],
    going: [howDear, notTalkedOut],
  },
  {
    // Ask for help: a friend first, else at the inn where many hear.
    id: 'seek_help', on: 'taken', task: 'seek_help', priority: 3, weight: 3, retry: 720,
    leans: { caution: 1.2, sociability: 0.8 },
    considerations: [howDear, notTalkedOut, consider('not asked yet', inputs.concern('asked'), curves.no)],
  },
  {
    // Someone of theirs did not come home: ask after them where people gather.
    id: 'look_for', on: 'missing', task: 'look_for', priority: 2, weight: 2.5, retry: 720, replans: 1,
    leans: { caution: 0.4, sociability: 0.4 },
    going: [howDear],
    considerations: [howDear, consider('not asked yet', inputs.concern('asked'), curves.no)],
  },
  {
    // Word of it, to their house: those at home may not know yet.
    id: 'bring_word', on: 'word', task: 'bring_word', priority: 2, weight: 2, retry: 360, replans: 1,
    leans: { kindness: 1, sociability: 0.5 },
    considerations: [consider('how dear', inputs.concern(), { kind: 'linear', slope: 0.8, offset: 0.2 })],
  },
  // ---- something of theirs lost
  {
    // Retrace one's steps: look along the ways one walked that day.
    id: 'retrace', on: 'lost', task: 'retrace', priority: 1, weight: 2, retry: 720, replans: 1,
    leans: { diligence: 1, caution: 0.3 },
    going: [howDear, ...byDay],
    considerations: [howDear, notYet('looked', 'not looked yet'), ...byDay],
  },
  {
    // Ask for it: a notice on the inn's board (or asking round when there is none); sooner for the outgoing, after a look for the rest.
    id: 'ask_for_it', on: 'lost', task: 'ask_for_it', priority: 1, weight: 2, retry: 720, replans: 1,
    leans: { sociability: 1 },
    going: [howDear],
    considerations: [howDear, notYet('asked', 'not asked yet'), ...byDay,
      consider('looked, or some while gone', inputs.concern('gone'), { kind: 'linear', slope: 0.7, offset: 0.3 })],
  },
  // ---- something of theirs kept by whoever found it
  {
    // Go to them and ask for it back.
    id: 'ask_back', on: 'kept', task: 'ask_back', priority: 1, weight: 2, retry: 1440, replans: 1,
    leans: { boldness: 0.8, sociability: 0.4, caution: -0.4 },
    going: [howDear],
    considerations: [howDear, notYet('asked', 'not asked yet'), ...byDay],
  },
  // ---- a wrong done them (asked back, refused)
  {
    // Have it out with them, at their door.
    id: 'have_it_out', on: 'grudge', task: 'have_it_out', priority: 1, weight: 1.6, retry: 1440, replans: 1,
    leans: { boldness: 1.2, kindness: -1, caution: -0.8 },
    going: [howDear, notTalkedOut],
    considerations: [howDear, notTalkedOut, notYet('had_out', 'not had out yet'), ...byDay],
  },
  {
    // Speak of it where people gather: what they did gets round.
    id: 'speak_of_it', on: 'grudge', task: 'speak_of_it', priority: 1, weight: 1.6, retry: 1440, replans: 1,
    leans: { sociability: 1, kindness: -0.6 },
    going: [howDear, notTalkedOut],
    considerations: [howDear, notTalkedOut, notYet('spoken', 'not spoken of yet'), ...byDay],
  },
  // ---- running short of what the house lives by (firewood, ale)
  {
    // Get more in: from whoever deals in it, else fetch it oneself from where it comes from.
    id: 'restock', on: 'short', task: 'restock', priority: 1, weight: 2.2, retry: 720, replans: 2,
    leans: { diligence: 1.2 },
    going: [howDear, able],
    considerations: [howDear, notYet('ordered', 'not seen to yet'), ...byDay, able],
  },
  {
    // An order to bring: someone asked them for what they deal in.
    id: 'deliver', on: 'order', task: 'deliver', priority: 1, weight: 2.4, retry: 360, replans: 2,
    leans: { diligence: 1, kindness: 0.3 },
    considerations: [howDear, ...byDay],
  },
  {
    // Someone dear to them asked for help: go to them, and go along.
    id: 'stand_by', on: 'asked', task: 'stand_by', priority: 3, weight: 2.5, commitment: 0.8, retry: 1440, replans: 4,
    leans: { kindness: 1.2, boldness: 1, caution: -1 },
    considerations: [howDear, notTalkedOut, notHopeless, able],
    going: [howDear, notTalkedOut],
  },
  // ---- adventuring (plan 4b, src/people/calling.ts): one who took it up goes out to a camp on a day they choose
  {
    id: 'venture', on: 'venture', task: 'venture', priority: 2, weight: 2.2, retry: 1440, replans: 1,
    leans: { boldness: 1, caution: -0.5 },
    going: [able],
    considerations: [howDear, able, notYet('done', 'not back yet'), consider('after seven', inputs.hour(), { kind: 'step', at: 7 }),
      // (Out and back by daylight: nobody sets out for a camp after the morning.)
      consider('before eleven', inputs.hour(), { kind: 'step', at: 11, invert: true })],
  },
];

/** World-state keys of a person's beliefs about someone taken (`who`) and their takers (`by`). */
export const KEY = {
  heldAt: (who: unknown) => `held_at:${who}`,
  seen: (by: unknown) => `foes_of:${by}`,
  askedRound: (who: unknown) => `asked_round:${who}`,
  friend: (who: unknown) => `friend:${who}`,
  /** The ways walked the day a thing went missing (legs `from\tto`, one a line: places hold `|` and `>`). */
  walked: (thing: unknown) => `walked:${thing}`,
  /** Whose house to go to for what one is short of. */
  dealer: (what: unknown) => `dealer:${what}`,
  /** Where one gets it oneself (the woods, the next village's alehouse). */
  source: (what: unknown) => `source:${what}`,
} as const;

const str = (v: unknown) => (v === undefined || v === null || v === false ? null : String(v));

/** Something to fight with first (an axe from the woodpile, a cudgel, a spear off the wall), then `task` again. */
const armFirst = (task: string): Method => ({ name: 'take up arms first', pre: (b) => !b.armed && !!b.able, subtasks: (_b, a) => ['arm', { task, args: a, later: true }] });

export const GOAL_DOMAIN: Domain = {
  tasks: {
    go_after: {
      kind: 'compound', methods: [
        armFirst('go_after'),
        { name: 'go where they are held', pre: (b, a) => !!str(b[KEY.heldAt(a.who)]), subtasks: (_b, a) => [{ task: 'free', args: a }] },
        { name: 'look where their takers were seen', pre: (b, a) => !!str(b[KEY.seen(a.by)]), subtasks: (_b, a) => [{ task: 'search', args: a }, { task: 'go_after', args: a, later: true }] },
        { name: 'ask around first', pre: (b, a) => !b[KEY.askedRound(a.who)], subtasks: (_b, a) => [{ task: 'ask_round', args: a }, { task: 'go_after', args: a, later: true }] },
      ],
    },
    seek_help: {
      kind: 'compound', methods: [
        { name: 'ask a friend', pre: (b, a) => !!str(b[KEY.friend(a.who)]), subtasks: (_b, a) => [{ task: 'plead_friend', args: a }] },
        { name: 'ask at the inn', subtasks: (_b, a) => [{ task: 'plead', args: a }] },
      ],
    },
    retrace: { kind: 'compound', methods: [{ name: 'along the ways walked that day', pre: (b, a) => !!str(b[KEY.walked(a.thing)]),
      subtasks: (b, a) => String(b[KEY.walked(a.thing)]).split('\n').map((leg) => { const [from, to] = leg.split('\t'); return { task: 'look', args: { ...a, from, to } }; }) }] },
    look: { kind: 'primitive', activity: 'look', place: (_b, a) => String(a.to), minutes: 12, outdoors: true },
    ask_for_it: { kind: 'compound', methods: [
      { name: 'a notice on the board', pre: (b) => !!str(b.board), subtasks: (_b, a) => [{ task: 'post', args: a }] },
      { name: 'ask round', subtasks: (_b, a) => [{ task: 'ask_round', args: { ...a, who: a.thing } }] },
    ] },
    post: { kind: 'primitive', activity: 'post', place: (b) => String(b.board), minutes: 8 },
    ask_back: { kind: 'compound', methods: [{ name: 'at their door', subtasks: (_b, a) => [{ task: 'ask_back_at', args: a }] }] },
    ask_back_at: { kind: 'primitive', activity: 'ask back', place: (_b, a) => String(a.home), minutes: 10 },
    have_it_out: { kind: 'compound', methods: [{ name: 'at their door', subtasks: (_b, a) => [{ task: 'quarrel', args: a }] }] },
    quarrel: { kind: 'primitive', activity: 'quarrel', place: (_b, a) => String(a.home), minutes: 15 },
    speak_of_it: { kind: 'compound', methods: [{ name: 'where people gather', subtasks: (_b, a) => [{ task: 'speak', args: a }] }] },
    speak: { kind: 'primitive', activity: 'speak', place: (b) => String(b.asking), minutes: 25 },
    restock: { kind: 'compound', methods: [
      { name: 'from whoever deals in it', pre: (b, a) => !!str(b[KEY.dealer(a.what)]), subtasks: (_b, a) => [{ task: 'order', args: a }] },
      { name: 'fetch it from where it comes from', pre: (b, a) => !!str(b[KEY.source(a.what)]), subtasks: (_b, a) => [{ task: 'gather', args: a }, { task: 'stack', args: a }] },
    ] },
    order: { kind: 'primitive', activity: 'order', place: (b, a) => String(b[KEY.dealer(a.what)]), minutes: 10 },
    gather: { kind: 'primitive', activity: 'gather', place: (b, a) => String(b[KEY.source(a.what)]), minutes: 90, outdoors: true },
    stack: { kind: 'primitive', activity: 'stack', place: (_b, a) => String(a.at), minutes: 10 },
    deliver: { kind: 'compound', methods: [{ name: 'bring it', pre: (b, a) => !!str(b[KEY.source(a.what)]), subtasks: (_b, a) => [{ task: 'gather', args: a }, { task: 'stack', args: a }] }] },
    look_for: { kind: 'compound', methods: [{ name: 'ask after them', subtasks: (_b, a) => [{ task: 'ask_round', args: a }] }] },
    bring_word: { kind: 'compound', methods: [{ name: 'to their house', subtasks: (_b, a) => [{ task: 'tell', args: a }] }] },
    tell: { kind: 'primitive', activity: 'tell', place: (_b, a) => String(a.home), minutes: 15 },
    stand_by: { kind: 'compound', methods: [{ name: 'go to them and go along', subtasks: (_b, a) => [{ task: 'offer', args: a }, { task: 'go_after', args: { who: a.who, by: a.by } }] }] },
    venture: { kind: 'compound', methods: [
      armFirst('venture'),
      { name: 'with the others, from the inn', pre: (b) => !!b.party && !!str(b.asking), subtasks: (_b, a) => [{ task: 'muster', args: a }, { task: 'delve', args: a }] },
      { name: 'out to the camp', subtasks: (_b, a) => [{ task: 'delve', args: a }] },
    ] },
    muster: { kind: 'primitive', activity: 'muster', place: (b) => String(b.asking), minutes: 20 },
    delve: { kind: 'primitive', activity: 'delve', place: (_b, a) => String(a.place), minutes: 120, outdoors: true },
    arm: { kind: 'primitive', activity: 'arm', place: (b) => String(b.home), minutes: 5, effects: () => ({ armed: true }) },
    free: { kind: 'primitive', activity: 'free', place: (b, a) => String(b[KEY.heldAt(a.who)]), minutes: 30, outdoors: true, pre: (b, a) => !!str(b[KEY.heldAt(a.who)]) },
    search: { kind: 'primitive', activity: 'search', place: (b, a) => String(b[KEY.seen(a.by)]), minutes: 40, outdoors: true, pre: (b, a) => !!str(b[KEY.seen(a.by)]) },
    ask_round: { kind: 'primitive', activity: 'ask', place: (b) => String(b.asking), minutes: 30, effects: (_b, a) => ({ [KEY.askedRound(a.who)]: true }) },
    plead_friend: { kind: 'primitive', activity: 'plead', place: (b, a) => String(b[KEY.friend(a.who)]), minutes: 15 },
    plead: { kind: 'primitive', activity: 'plead', place: (b) => String(b.asking), minutes: 25 },
    offer: { kind: 'primitive', activity: 'offer', place: (_b, a) => String(a.home), minutes: 5 },
  },
};

/** What a person's mind holds that their troubles are read from (the society's community, seen through one person). */
export interface Troubled {
  /** Someone they believe taken (and by what kind of foe). */
  readonly taken: readonly { readonly who: string; readonly by: string; readonly since: number; readonly home: string; /** How many others live there (besides `who` and the one who believes it). */ readonly others: number }[];
  /** Someone of theirs they found gone from home, and since when (not known taken). */
  readonly missing: readonly { readonly who: string; readonly since: number }[];
  /** Have they asked around after `who` lately? */
  askedRound(who: string): boolean;
  /** Their own house (`home:…`). */
  readonly home: string;
  /** Have they brought word of `who`'s trouble to their house already? */
  broughtWord(who: string): boolean;
  /** Who asked them (or in their hearing) for help, about whom. */
  readonly asked: readonly { readonly asker: string; readonly who: string; readonly by: string; readonly home: string }[];
  /** How dear each person is to them (`careFor`). */
  care(other: string): number;
  /** Did they ask for help about `who` themselves, and when? */
  askedAbout(who: string): number | null;
  /** When were they last talked out of going after `who` (null: never)? */
  talkedOut(who: string): number | null;
  /** How many others they believe have gone after `who`. */
  goneAfter(who: string): number;
  /** How threatening they find foes of this kind (0..1). */
  dread(by: string): number;
  /** Their own things they know are lost and not given up: what, how long gone, whether they looked or asked. */
  readonly lost?: readonly { readonly thing: string; readonly dear: number; readonly gone: number; readonly looked: boolean; readonly asked: boolean }[];
  /** Their things they believe someone found and kept: who, their house, whether they asked for it back. */
  readonly kept?: readonly { readonly thing: string; readonly who: string; readonly home: string; readonly dear: number; readonly asked: boolean }[];
  /** Those who wronged them (refused what was theirs), how much it rankles, and whether they had it out or spoke of it. */
  readonly grudges?: readonly { readonly who: string; readonly home: string; readonly thing: string; readonly rankles: number; readonly hadOut: boolean; readonly spoken: boolean }[];
  /** What their house runs short of (`what`, where it is kept), and whether they saw to it. */
  readonly short?: readonly { readonly what: string; readonly store: string; readonly at: string; readonly ordered: boolean; readonly duty: number }[];
  /** Orders brought to them: what, for whom, where to bring it. */
  readonly orders?: readonly { readonly what: string; readonly by: string; readonly store: string; readonly at: string }[];
}

/** A person's concerns from what they believe (`aims`' `World.concerns`). Pure. */
export function concernsOf(me: string, m: Troubled, t: number): Concern[] {
  const out: Concern[] = [];
  for (const k of m.taken) {
    if (k.who === me) continue;
    const stake = m.care(k.who);
    if (stake < CARE_AT) continue;
    const asked = m.askedAbout(k.who), out_ = m.talkedOut(k.who);
    out.push({
      kind: 'taken', key: k.who, args: { who: k.who, by: k.by }, stake,
      data: {
        asked: asked !== null, persuaded: out_ !== null && t - out_ < TALKED_OUT_FOR, helped: Math.min(1, m.goneAfter(k.who) / 2),
        threat: m.dread(k.by), waited: asked === null ? 0 : Math.min(1, (t - asked) / (2 * 1440)),
      },
    });
  }
  for (const k of m.missing) {
    if (k.who === me || m.taken.some((x) => x.who === k.who)) continue;
    const stake = m.care(k.who);
    if (stake < CARE_AT) continue;
    out.push({ kind: 'missing', key: k.who, args: { who: k.who }, stake, data: { asked: m.askedRound(k.who) } });
  }
  for (const k of m.taken) {
    if (k.who === me || k.others === 0 || m.broughtWord(k.who)) continue;
    const stake = m.care(k.who);
    if (stake < WORD_AT) continue;
    out.push({ kind: 'word', key: k.who, args: { who: k.who, by: k.by, home: k.home }, stake });
  }
  for (const a of m.asked) {
    // (Someone dear to them already: it is their own trouble, `taken`, not a friend's.)
    if (a.asker === me || a.who === me || m.care(a.who) >= CARE_AT) continue;
    const stake = m.care(a.asker) * 0.9;
    if (stake < CARE_AT || !m.taken.some((k) => k.who === a.who)) continue;
    const out_ = m.talkedOut(a.who);
    out.push({
      kind: 'asked', key: `${a.asker}/${a.who}`, args: { who: a.who, by: a.by, asker: a.asker, home: a.home }, stake,
      data: { persuaded: out_ !== null && t - out_ < TALKED_OUT_FOR, threat: m.dread(a.by) },
    });
  }
  for (const l of m.lost ?? []) out.push({ kind: 'lost', key: l.thing, args: { thing: l.thing }, stake: l.dear, data: { looked: l.looked, asked: l.asked, gone: l.looked ? 1 : Math.min(1, l.gone / 720) } });
  for (const k of m.kept ?? []) out.push({ kind: 'kept', key: k.thing, args: { thing: k.thing, who: k.who, home: k.home }, stake: k.dear, data: { asked: k.asked } });
  for (const g of m.grudges ?? []) {
    const out_ = m.talkedOut(g.who);
    out.push({ kind: 'grudge', key: g.who, args: { who: g.who, home: g.home, thing: g.thing }, stake: g.rankles, data: { had_out: g.hadOut, spoken: g.spoken, persuaded: out_ !== null && t - out_ < TALKED_OUT_FOR } });
  }
  for (const x of m.short ?? []) out.push({ kind: 'short', key: x.what, args: { what: x.what, store: x.store, at: x.at }, stake: x.duty, data: { ordered: x.ordered } });
  for (const o of m.orders ?? []) out.push({ kind: 'order', key: `${o.what}@${o.store}`, args: { what: o.what, store: o.store, at: o.at, by: o.by }, stake: 0.8 });
  return out;
}

/** A plain world-state for plans, merged into the beliefs the society hands aims. */
export type GoalBeliefs = Record<string, Beliefs[string]>;
