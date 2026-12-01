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
import { consider, curves, inputs, type Beliefs, type Concern, type Domain, type GoalSpec } from '@futuremagic/aims';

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
    considerations: [howDear, consider('not asked yet', inputs.concern('asked'), curves.no)],
  },
  {
    // Word of it, to their house: those at home may not know yet.
    id: 'bring_word', on: 'word', task: 'bring_word', priority: 2, weight: 2, retry: 360, replans: 1,
    leans: { kindness: 1, sociability: 0.5 },
    considerations: [consider('how dear', inputs.concern(), { kind: 'linear', slope: 0.8, offset: 0.2 })],
  },
  {
    // Someone dear to them asked for help: go to them, and go along.
    id: 'stand_by', on: 'asked', task: 'stand_by', priority: 3, weight: 2.5, commitment: 0.8, retry: 1440, replans: 4,
    leans: { kindness: 1.2, boldness: 1, caution: -1 },
    considerations: [howDear, notTalkedOut, notHopeless, able],
    going: [howDear, notTalkedOut],
  },
];

/** World-state keys of a person's beliefs about someone taken (`who`) and their takers (`by`). */
export const KEY = {
  heldAt: (who: unknown) => `held_at:${who}`,
  seen: (by: unknown) => `foes_of:${by}`,
  askedRound: (who: unknown) => `asked_round:${who}`,
  friend: (who: unknown) => `friend:${who}`,
} as const;

const str = (v: unknown) => (v === undefined || v === null || v === false ? null : String(v));

export const GOAL_DOMAIN: Domain = {
  tasks: {
    go_after: {
      kind: 'compound', methods: [
        // Something to fight with first: an axe from the woodpile, a cudgel, a spear off the wall.
        { name: 'take up arms first', pre: (b) => !b.armed && !!b.able, subtasks: (_b, a) => ['arm', { task: 'go_after', args: a, later: true }] },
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
    look_for: { kind: 'compound', methods: [{ name: 'ask after them', subtasks: (_b, a) => [{ task: 'ask_round', args: a }] }] },
    bring_word: { kind: 'compound', methods: [{ name: 'to their house', subtasks: (_b, a) => [{ task: 'tell', args: a }] }] },
    tell: { kind: 'primitive', activity: 'tell', place: (_b, a) => String(a.home), minutes: 15 },
    stand_by: { kind: 'compound', methods: [{ name: 'go to them and go along', subtasks: (_b, a) => [{ task: 'offer', args: a }, { task: 'go_after', args: { who: a.who, by: a.by } }] }] },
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
  return out;
}

/** A plain world-state for plans, merged into the beliefs the society hands aims. */
export type GoalBeliefs = Record<string, Beliefs[string]>;
