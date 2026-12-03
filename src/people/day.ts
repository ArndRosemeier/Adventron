/**
 * How Adventron's people weigh their day (plan 2e), in @futuremagic/aims' terms: their needs, what each kind of
 * activity answers and what speaks against it, how they respond to rain, a fight near by, a greeting, news. The same
 * rules for everyone; who they are (their habits, their nature) comes from the setting's inhabitants and their minds.
 *
 * What the things offer (@futuremagic/things: the anvil's "hammer at the anvil", the bed's "sleep") is turned into
 * the activities weighed here by `OFFERED`: which activity it is, what the body does there, how long one go takes and
 * what it answers.
 */
import { consider, curves, inputs, type ActivitySpec, type Habits, type NeedSpec, type ReactionSpec } from '@futuremagic/aims';

export const NEEDS: Readonly<Record<string, NeedSpec>> = {
  hunger: { rise: 0.06, start: 0.2, urgency: curves.pressing },
  rest: { rise: 0.035, start: 0.2 },
  company: { rise: 0.03, start: 0.3 },
  /** The day's work: a trade's, or the household's chores. */
  work: { rise: 0.045, start: 0.4 },
};

/** A walk of four hours or more makes anything near worthless (a walk across town at a body's pace is most of an hour). */
const near = consider('walk', inputs.walk(240), { kind: 'power', exponent: 2, scale: -1, offset: 1 });
/** Hard to keep at work starving or dropping. */
const fit = [
  consider('not starving', inputs.need('hunger'), { kind: 'logistic', mid: 0.85, steepness: 15, invert: true }),
  consider('not dropping', inputs.need('rest'), { kind: 'logistic', mid: 0.9, steepness: 15, invert: true }),
];
/** One wants water once a morning, not all morning: a chore done at the same place lately weighs less each time. */
const fresh = consider('not done lately', (s) => Number(s.opportunity?.data?.done ?? 0), { kind: 'linear', slope: -0.28, offset: 1 });
/** Work goes round the shop (the fire, the anvil, the tub): the same task over and over for hours weighs a little less each time. */
const round = consider('not the same task all along', (s) => Number(s.opportunity?.data?.done ?? 0), { kind: 'linear', slope: -0.12, offset: 1 });
const dry = consider('rain on them', inputs.exposed('rain'), { kind: 'linear', slope: -1.2, offset: 1 });
/**
 * Work that can be done out of doors (the bench before the door) is done there while the weather holds: the same work
 * shut in the house weighs less (P5: a trade is seen at work, not only going in and out of its door).
 */
const seen = consider('out in the light', (s) => Number(s.opportunity?.data?.inside ?? 0), { kind: 'linear', slope: -0.35, offset: 1 });

/** When the market's stalls are kept (hours): set out after half past seven, packed up at half past five. */
export const MARKET_HOURS = [7.5, 17.5] as const;

export const ACTIVITIES: readonly ActivitySpec[] = [
  { id: 'work', leans: { diligence: 1 }, considerations: [consider('work to do', inputs.need('work'), { kind: 'linear', slope: 0.7, offset: 0.3 }), near, dry, seen, round, ...fit] },
  { id: 'chores', leans: { diligence: 1 }, considerations: [consider('work to do', inputs.need('work'), { kind: 'linear', slope: 0.7, offset: 0.2 }), near, dry, seen, fresh, ...fit] },
  { id: 'eat', considerations: [consider('hunger', inputs.need('hunger'), { kind: 'logistic', mid: 0.3, steepness: 10 }), near, fresh] },
  { id: 'inn', leans: { sociability: 1 }, considerations: [consider('company', inputs.need('company'), { kind: 'linear', slope: 0.8, offset: 0.2 }), near] },
  { id: 'market', leans: { sociability: 1, curiosity: 0.5 }, considerations: [consider('company', inputs.need('company'), { kind: 'linear', slope: 0.8, offset: 0.2 }), near, dry, fresh] },
  { id: 'sleep', considerations: [consider('tired', inputs.need('rest'), { kind: 'linear', slope: 0.8, offset: 0.25 })] },
  // Something of one's own to see to (a notice to pin up or take down, a found thing to take back): by day, as it presses.
  {
    id: 'errand', considerations: [
      consider('something to see to', (s) => Number(s.opportunity?.data?.urge ?? 0), { kind: 'linear', slope: 1, offset: 0 }),
      consider('after seven', (s) => s.hour, { kind: 'step', at: 7 }), consider('before nine', (s) => s.hour, { kind: 'step', at: 21, invert: true }),
      near, dry, ...fit,
    ],
  },
  // Work taken on for another house (a hand at the inn): of an evening, when it is busiest, as the work presses.
  {
    id: 'help', considerations: [
      consider('work to do', inputs.need('work'), { kind: 'linear', slope: 0.6, offset: 0.4 }),
      consider('after five', (s) => s.hour, { kind: 'step', at: 17.5 }), consider('before midnight', (s) => s.hour, { kind: 'step', at: 23.5, invert: true }),
      near, round, ...fit,
    ],
  },
  // Keeping one's household's stall on the market (people/stalls.ts): through the market's hours, whatever one's own kind of
  // day (the baker's girl, the farmer's wife); not on the seventh day, less in the rain; meals and a rest still come first.
  {
    id: 'sell', weight: 1.3, leans: { diligence: 0.5, sociability: 0.5 }, considerations: [
      consider('work to do', inputs.need('work'), { kind: 'linear', slope: 0.4, offset: 0.6 }),
      // (Dinner calls one away from the counter for a while: the stall stands unkept over it.)
      consider('not hungry', inputs.need('hunger'), { kind: 'logistic', mid: 0.55, steepness: 10, invert: true }),
      consider('the market open', (s) => s.hour, { kind: 'step', at: MARKET_HOURS[0] }), consider('not yet shut', (s) => s.hour, { kind: 'step', at: MARKET_HOURS[1], invert: true }),
      consider('a market day', (s) => (s.day % 7 === 6 ? 0 : 1), { kind: 'step', at: 0.5 }),
      near, consider('rain on them', inputs.exposed('rain'), { kind: 'linear', slope: -0.6, offset: 1 }), ...fit,
    ],
  },
  // A rest is taken near where one is: nobody walks across town in the middle of the afternoon to sit down.
  { id: 'rest', weight: 0.5, considerations: [consider('tired', inputs.need('rest'), curves.rising), consider('walk', inputs.walk(80), { kind: 'power', exponent: 2, scale: -1, offset: 1 })] },
];

export const REACTIONS: readonly ReactionSpec[] = [
  {
    kind: 'rain', priority: 2,
    responses: [
      { id: 'shelter', reconsider: true, considerations: [consider('out in it', inputs.outdoorsNow(), curves.yes)] },
      { id: 'keep', considerations: [consider('out in it', inputs.outdoorsNow(), { kind: 'step', at: 0.5, low: 1, high: 0.3 })] },
    ],
  },
  {
    kind: 'fight', priority: 5,
    responses: [
      { id: 'watch', activity: 'watch', here: true, minutes: 20, leans: { curiosity: 1, boldness: 1, caution: -1 }, considerations: [consider('close by', inputs.reaction('near'), curves.rising)] },
      { id: 'flee', activity: 'flee', minutes: 40, leans: { caution: 1.5 }, considerations: [consider('close by', inputs.reaction('near'), curves.rising), near] },
      { id: 'keep', weight: 0.5, considerations: [consider('close by', inputs.reaction('near'), curves.falling)] },
    ],
  },
  {
    kind: 'greeting', priority: 1,
    responses: [
      { id: 'greet', activity: 'greet', here: true, minutes: 2, leans: { sociability: 1 }, considerations: [] },
      { id: 'keep', weight: 0.8, leans: { sociability: -1 }, considerations: [] },
    ],
  },
  {
    // Spoken to by the hero: they stop where they are and turn to answer for as long as the happening lasts (the
    // society keeps it while the hero says something now and then, Society.addressed). Only what presses more (a
    // fight, fleeing, a rescue) keeps them going, and they say so (app/voices.ts).
    kind: 'talk', priority: 3,
    responses: [
      { id: 'answer', activity: 'greet', here: true, leans: { sociability: 1, kindness: 0.5 }, considerations: [] },
    ],
  },
  { kind: 'news', priority: 4, responses: [{ id: 'think', reconsider: true, considerations: [] }] },
  // Taken: held where their takers keep them until someone frees them (src/people/goals.ts).
  { kind: 'held', priority: 9, responses: [{ id: 'held', activity: 'held', considerations: [] }] },
  // On a journey (src/people/travel.ts): down the road and away until back; one from elsewhere, staying at the inn.
  { kind: 'away', priority: 8, responses: [{ id: 'go', activity: 'away', considerations: [] }] },
  { kind: 'visit', priority: 8, responses: [{ id: 'stay', activity: 'visit', considerations: [] }] },
  // Gone along with the hero (plan 4c): with them until they part; leaving of their own accord, they say why and go.
  { kind: 'follow', priority: 6, responses: [{ id: 'follow', activity: 'follow', here: true, considerations: [] }] },
  // A word beside the hero as a fight they stood in is won, or one held is got free; then on with them.
  { kind: 'won_beside', priority: 7, responses: [{ id: 'say', activity: 'won_beside', here: true, minutes: 2, considerations: [] }] },
  { kind: 'freed_beside', priority: 7, responses: [{ id: 'say', activity: 'freed_beside', here: true, minutes: 2, considerations: [] }] },
  { kind: 'leave_hurt', priority: 7, responses: [{ id: 'go', activity: 'leave_hurt', here: true, minutes: 10, considerations: [] }] },
  { kind: 'leave_home', priority: 7, responses: [{ id: 'go', activity: 'leave_home', here: true, minutes: 10, considerations: [] }] },
  // Found the hero fallen and brought them in: by them, at their house, until they are up and about (plan 4c).
  { kind: 'nurse', priority: 7, responses: [{ id: 'nurse', activity: 'nurse', considerations: [] }] },
  // Asking the hero for help: up to them, and say it (plan 4d).
  { kind: 'ask_hero', priority: 6, responses: [{ id: 'ask', activity: 'ask_hero', here: true, minutes: 12, considerations: [] }] },
  // Thanking the hero for one of their house they freed: up to them, and say it (and give what they can).
  { kind: 'thank_hero', priority: 6, responses: [{ id: 'thank', activity: 'thank_hero', here: true, minutes: 8, considerations: [] }] },
  { kind: 'leave_night', priority: 7, responses: [{ id: 'go', activity: 'leave_night', here: true, minutes: 10, considerations: [] }] },
];

/** What the body does at an activity (the body's activity ids), and how it is held. */
export type Act = 'idle' | 'talk' | 'hammer' | 'stoke' | 'quench' | 'sit' | 'eat' | 'mend' | 'sleep' | 'tend' | 'fetch' | 'chop' | 'draw' | 'bench' | 'gather' | 'bound';

/** A thing's offer as an activity of the day: which, what the body does, one go's minutes, what it answers and costs. */
export interface Offered {
  readonly activity: string;
  readonly act: Act;
  readonly minutes: number;
  readonly relieves: Readonly<Record<string, number>>;
  readonly costs?: Readonly<Record<string, number>>;
}

const toil = { rest: 0.02, hunger: 0.03 };

/** By the things' activity name (classic/homes.ts). Offers not here are not part of anyone's day. */
export const OFFERED: Readonly<Record<string, Offered>> = {
  'hammer at the anvil': { activity: 'work', act: 'hammer', minutes: 45, relieves: { work: 0.11 }, costs: toil },
  'work the bellows': { activity: 'work', act: 'stoke', minutes: 20, relieves: { work: 0.03 }, costs: toil },
  'light the forge': { activity: 'work', act: 'stoke', minutes: 15, relieves: { work: 0.02 } },
  'fetch wood': { activity: 'chores', act: 'fetch', minutes: 15, relieves: { work: 0.06 } },
  'tend the garden': { activity: 'chores', act: 'tend', minutes: 45, relieves: { work: 0.15 } },
  eat: { activity: 'eat', act: 'eat', minutes: 30, relieves: { hunger: 0.6, company: 0.08 } },
  mend: { activity: 'chores', act: 'mend', minutes: 40, relieves: { work: 0.1 } },
  sleep: { activity: 'sleep', act: 'sleep', minutes: 60, relieves: { rest: 0.15 } },
  sit: { activity: 'rest', act: 'sit', minutes: 30, relieves: { rest: 0.05 } },
  // ---- the inn (classic/innProps.ts)
  drink: { activity: 'inn', act: 'sit', minutes: 50, relieves: { company: 0.35, rest: 0.03 } },
  'drink at the bar': { activity: 'inn', act: 'idle', minutes: 25, relieves: { company: 0.25 } },
  'keep the bar': { activity: 'work', act: 'idle', minutes: 45, relieves: { work: 0.08 } },
  'clear the table': { activity: 'work', act: 'tend', minutes: 4, relieves: { work: 0.02 } },
  'clear the bar': { activity: 'work', act: 'tend', minutes: 4, relieves: { work: 0.02 } },
  'mop up': { activity: 'work', act: 'tend', minutes: 3, relieves: { work: 0.02 } },
  'tend the fire': { activity: 'work', act: 'stoke', minutes: 10, relieves: { work: 0.02 } },
  'cook at the fire': { activity: 'work', act: 'stoke', minutes: 40, relieves: { work: 0.1 } },
  'read the notices': { activity: 'inn', act: 'idle', minutes: 6, relieves: { company: 0.05 } },
  // ---- a shut house's work out of doors (classic/homes.ts, P5)
  'work at the bench': { activity: 'work', act: 'bench', minutes: 50, relieves: { work: 0.12 }, costs: toil },
  'bake at the oven': { activity: 'work', act: 'stoke', minutes: 40, relieves: { work: 0.1 }, costs: toil },
  'mend the nets': { activity: 'work', act: 'bench', minutes: 50, relieves: { work: 0.12 }, costs: toil },
  'shift the cargo': { activity: 'work', act: 'fetch', minutes: 45, relieves: { work: 0.12 }, costs: toil },
  'work the field': { activity: 'work', act: 'tend', minutes: 60, relieves: { work: 0.14 }, costs: toil },
  'hang out the washing': { activity: 'chores', act: 'gather', minutes: 25, relieves: { work: 0.07 } },
  'split wood': { activity: 'chores', act: 'chop', minutes: 25, relieves: { work: 0.08 } },
  'feed the hens': { activity: 'chores', act: 'gather', minutes: 15, relieves: { work: 0.05 } },
  'water the beasts': { activity: 'chores', act: 'draw', minutes: 20, relieves: { work: 0.06 } },
  'fork hay': { activity: 'chores', act: 'fetch', minutes: 20, relieves: { work: 0.06 } },
  // ---- the town's own places and an open house's doorway (classic/homes.ts)
  'draw water': { activity: 'chores', act: 'draw', minutes: 25, relieves: { work: 0.12 } },
  'wait at the well': { activity: 'chores', act: 'idle', minutes: 4, relieves: { work: 0.01 } },
  'meet at the market': { activity: 'market', act: 'talk', minutes: 45, relieves: { company: 0.3 } },
  'take shelter': { activity: 'flee', act: 'idle', minutes: 40, relieves: {} },
  // ---- the market's stalls (classic/homes.ts market-stall, people/stalls.ts)
  'keep the stall': { activity: 'sell', act: 'idle', minutes: 60, relieves: { work: 0.12 } },
  'buy at the stall': { activity: 'chores', act: 'talk', minutes: 8, relieves: { work: 0.03 } },
};

/** Habits for a day of work (a smith's: up before six, at the anvil till evening, the inn after supper). */
export const SMITH_HABITS: Habits = {
  sleep: { hours: [[0, 1], [4.5, 1], [5.5, 0.02], [21, 0.02], [22, 1]] },
  work: { hours: [[5.5, 0], [6.75, 1], [11.75, 1], [12, 0.1], [13, 0.1], [13.25, 1], [17.5, 1], [18.5, 0.05]], off: (d) => d % 7 === 6, offValue: 0.02 },
  chores: { hours: [[5.5, 0.2], [18.5, 0.2], [19, 0]] },
  eat: { hours: [[5, 0.05], [6, 0.9], [7, 0.9], [7.5, 0.15], [11.5, 0.15], [11.75, 0.6], [12, 1], [13.25, 1], [13.75, 0.15], [18.5, 0.15], [19, 1], [19.75, 1], [20.25, 0.05]] },
  inn: { hours: [[18.5, 0], [19.75, 1], [21.75, 1], [22.25, 0]] },
  market: { hours: [[0, 0]] },
  rest: { hours: [[0, 0.6], [24, 0.6]] },
};

/** Habits for a household's day (up after the smith, chores in the morning, the market in the afternoon). */
export const HOUSEHOLD_HABITS: Habits = {
  sleep: { hours: [[0, 1], [6.5, 1], [7.5, 0.02], [20.5, 0.02], [21, 1]] },
  chores: { hours: [[7, 0], [8, 1], [11.5, 1], [11.75, 0.1], [16, 0.1], [16.5, 0.8], [17.5, 0.8], [18, 0]] },
  work: { hours: [[0, 0]] },
  eat: { hours: [[6, 0.05], [7.25, 0.9], [8, 0.9], [8.5, 0.15], [11.5, 0.15], [11.75, 0.6], [12, 1], [13.25, 1], [13.75, 0.15], [18.5, 0.15], [19, 1], [19.75, 1], [20.25, 0.05]] },
  market: { hours: [[13, 0], [13.5, 1], [16, 1], [16.5, 0.2], [19.75, 0.2], [20.25, 0]] },
  inn: { hours: [[0, 0]] },
  rest: { hours: [[0, 0.6], [24, 0.6]] },
};

type Hours = readonly (readonly [number, number])[];
/** Points round the clock in order (an hour past midnight wraps to the next morning's). */
const clock = (points: readonly (readonly [number, number])[]): Hours => points.map(([h, v]) => [((h % 24) + 24) % 24, v] as const).sort((a, b) => a[0] - b[0]);
/** Liking `v` from hour `from` to `to` (round midnight if `to` is the smaller), rising and falling over `edge` hours, `low` outside. */
const span = (from: number, to: number, v = 1, low = 0, edge = 0.5): Hours => clock([[from - edge, low], [from, v], [to < from ? to + 24 : to, v], [(to < from ? to + 24 : to) + edge, low]]);
/** Several spans of one habit, one after the other (they may touch, not overlap). */
const spans = (...s: Hours[]): Hours => {
  // Where one span's fall meets the next one's rise, the hour keeps the higher.
  const at = new Map<number, number>();
  for (const [h, v] of clock(s.flat())) at.set(h, Math.max(v, at.get(h) ?? 0));
  return [...at];
};
/** Abed from `bed` to `rise` (hours). */
const abed = (bed: number, rise: number): Hours => span(bed, rise, 1, 0.02);
/** Meals at `b`, `l` and `s` o'clock: breakfast an hour, dinner and supper longer. */
const meals = (b: number, l: number, s: number): Hours => clock([
  [b - 1, 0.05], [b, 0.9], [b + 0.75, 0.9], [b + 1.25, 0.15], [l - 0.25, 0.6], [l, 1], [l + 1, 1], [l + 1.5, 0.15], [s - 0.5, 0.15], [s, 1], [s + 0.75, 1], [s + 1.25, 0.05],
]);
const none: Hours = [[0, 0]];
const idle = (v: number): Hours => [[0, v], [12, v]];
/** The seventh day is kept from work. */
const sabbath = (d: number) => d % 7 === 6;
const day = (h: { sleep: Hours; work?: Hours; chores?: Hours; eat: Hours; inn?: Hours; market?: Hours; rest?: Hours }, workOff = true): Habits => ({
  sleep: { hours: h.sleep },
  work: { hours: h.work ?? none, ...(workOff ? { off: sabbath, offValue: 0.02 } : {}) },
  chores: { hours: h.chores ?? none },
  eat: { hours: h.eat },
  inn: { hours: h.inn ?? none },
  market: { hours: h.market ?? none },
  rest: { hours: h.rest ?? idle(0.6) },
});

/**
 * The kinds of life of the land's people beyond the smith's and the household's (plan 3c): when each likes to sleep,
 * work, eat and go out. Preferences, not a timetable: hunger, weariness, the weather and the others still decide.
 */
const KINDS: Readonly<Record<string, Habits>> = {
  /** At the trough at half past three, the first loaves out by six, selling till noon, a nap after. */
  baker: day({ sleep: abed(20.5, 3), work: span(3.5, 11), market: span(11, 12.5, 0.8), chores: span(15, 17, 0.7), eat: meals(7, 12.75, 18), rest: span(13.5, 15, 0.9) }),
  /** Dawn to dusk in the fields with a long dinner; a mug at the inn now and then. */
  farmer: day({ sleep: abed(21, 4.75), work: spans(span(5.25, 11.75), span(13.5, 18.5)), chores: span(19, 20, 0.6, 0, 0.25), eat: meals(5, 12, 19.25), inn: span(20, 21, 0.3) }),
  /** Out on the water before light, the catch sold by mid-morning, nets mended in the afternoon, the inn at dusk. */
  fisher: day({ sleep: abed(20.5, 3.5), work: span(4, 10), chores: span(13.25, 17), market: span(10.25, 11.5, 0.8), eat: meals(3.75, 12, 18), inn: span(18.75, 20.25, 0.6), rest: span(11.75, 12.75, 0.8, 0.3) }),
  /** The rites at dawn and dusk, the sick and the poor between; never at the inn. */
  keeper: day({ sleep: abed(21.5, 5), work: spans(span(5.25, 7, 1, 0, 0.25), span(9, 11.5, 0.7), span(17.25, 19, 1, 0, 0.25)), chores: span(13.5, 16.5, 0.8), market: span(11.5, 12, 0.4, 0, 0.25), eat: meals(7.5, 12.25, 19.5) }, false),
  /** The town's business at the hall, a walk round the market at noon, the inn's best seat in the evening. */
  reeve: day({ sleep: abed(22.5, 6.5), work: spans(span(8, 11.75), span(14, 17)), market: span(12, 12.75, 0.6, 0, 0.25), eat: meals(7, 13, 18.5), inn: span(19.5, 22, 0.7) }),
  /** A craftsman's shop hours, the shutters down at six, the inn after supper. */
  craft: day({ sleep: abed(22, 6), work: spans(span(7, 12), span(13, 18)), chores: span(18.25, 19, 0.5, 0, 0.25), eat: meals(6.5, 12, 18.75), inn: span(19.75, 21.5, 0.5), market: idle(0.05) }),
  /** Late up, the warehouse in the morning, the market at its busiest, the inn late. */
  merchant: day({ sleep: abed(23, 7), work: spans(span(8.25, 11), span(14, 17.25)), market: span(11, 13.5), eat: meals(7.75, 13.75, 19.25), inn: span(20, 22.75, 0.8) }),
  /** On the road from first light with the cart, home by supper. */
  carter: day({ sleep: abed(21, 4.5), work: span(5, 17), eat: meals(4.75, 11.75, 18), inn: span(18.75, 20.75, 0.7) }),
  /** Gathering in the dew, brewing and drying through the day, the market for what is wanted. */
  herbalist: day({ sleep: abed(21, 5.25), chores: span(5.75, 9.5), work: span(11.25, 17), market: span(9.75, 10.75, 0.5, 0, 0.25), eat: meals(9.75, 13, 18.5), rest: span(19.25, 20.75, 0.9, 0.4) }),
  /** The night watch: rounds from dusk to dawn, asleep through the morning, the inn before going out. */
  watch: day({ sleep: abed(7.5, 14.5), work: spans(span(19, 2.5), span(3.25, 6.5, 0.7, 0, 0.25)), eat: meals(15, 18.25, 6.75), inn: span(16.25, 18, 0.4), market: span(16, 16.5, 0.3, 0, 0.25) }, false),
  /** Heavy work on the quay from six, the inn till late. */
  labourer: day({ sleep: abed(22.75, 5.5), work: spans(span(6, 11.75), span(13, 17.5)), eat: meals(5.75, 12, 18), inn: span(18.5, 22.5) }),
  /** Old bones: up early, a little work in the morning, the market for company, a nap, abed early. */
  elder: day({ sleep: abed(20.75, 6), chores: span(8, 10.5, 0.7), market: span(10.5, 12, 0.6), eat: meals(7, 12.25, 17.75), inn: span(18.25, 19.75, 0.3), rest: idle(0.85) }),
  /** Up at ten, a little work after dinner, the inn half the night. */
  carouser: day({ sleep: abed(1.75, 10), work: span(14, 17, 0.5), market: span(12, 13.75, 0.6), eat: meals(10.5, 15, 19), inn: span(19.25, 1.25) }, false),
  /** Letters and accounts in the morning and the late afternoon, a long dinner and a rest between. */
  scribe: day({ sleep: abed(22.5, 6.25), work: spans(span(7.25, 11), span(14.5, 18)), market: span(11.25, 12, 0.5, 0, 0.25), eat: meals(6.75, 12.5, 18.75), rest: span(13.25, 14.25, 0.9, 0.5), inn: span(19.5, 20.5, 0.2) }),
  /** At the water with the washing from dawn, drying and folding in the afternoon. */
  washer: day({ sleep: abed(21, 5), work: span(5.5, 11), chores: span(13, 17), market: span(11.25, 12.25, 0.6, 0, 0.25), eat: meals(5.25, 12.5, 18.25) }),
  /** Out on the land (the flock, the woods, the snares) from before light till the evening. */
  herder: day({ sleep: abed(20.5, 4), work: span(4.5, 17.25), eat: meals(4.25, 12, 18), inn: span(18.5, 20, 0.4) }),
  /** An alehouse's keeper: brewing in the morning, the rest at noon, pouring from four till late. */
  /** The inn's keeper: the taproom set to rights in the morning, the bar from late morning till near midnight, a rest after dinner. */
  innkeeper: day({ sleep: abed(0.25, 6.75), chores: span(7.25, 10, 0.8), work: spans(span(10.5, 14), span(16.25, 0)), eat: meals(7, 14.25, 18.5), rest: span(14.5, 16, 0.9, 0.4) }, false),
  /** The inn's cook: the pot on before light, dinner and supper served, abed before the last drinkers go. */
  cook: day({ sleep: abed(22, 5), work: spans(span(5.5, 13), span(16.5, 21)), eat: meals(5.25, 13.25, 21.25), rest: span(13.5, 16, 0.8, 0.4) }, false),
  /** The potboy: up after the cook, errands and the mopping in the morning, the mugs till the last drinker goes. */
  potboy: day({ sleep: abed(0.5, 7.5), chores: span(8, 11.5), work: spans(span(12, 14), span(17, 0.25)), market: span(14.5, 15.5, 0.6, 0, 0.25), eat: meals(7.75, 14.25, 16.5), rest: span(15.75, 16.75, 0.6, 0.3) }, false),
  alewife: day({ sleep: abed(23.5, 7), work: spans(span(8, 11), span(16, 23)), chores: span(11.25, 13, 0.7), eat: meals(7.25, 13.25, 15.5), rest: span(13.75, 15.5, 0.9, 0.4) }, false),
};

/** The habits of a kind of life, by name (an inhabitant's `day`). */
export const DAYS: Readonly<Record<string, Habits>> = { smith: SMITH_HABITS, household: HOUSEHOLD_HABITS, ...KINDS };

/** Habits kept `minutes` later (negative: earlier) round the clock: one person's own hours within their kind of life. */
export function kept(base: Habits, minutes: number): Habits {
  if (!minutes) return base;
  const out: Record<string, Habits[string]> = {};
  for (const k of Object.keys(base)) out[k] = { ...base[k], hours: clock(base[k].hours.map(([x, y]) => [x + minutes / 60, y] as const)) };
  return out;
}
