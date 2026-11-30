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

export const ACTIVITIES: readonly ActivitySpec[] = [
  { id: 'work', leans: { diligence: 1 }, considerations: [consider('work to do', inputs.need('work'), { kind: 'linear', slope: 0.7, offset: 0.3 }), near, dry, round, ...fit] },
  { id: 'chores', leans: { diligence: 1 }, considerations: [consider('work to do', inputs.need('work'), { kind: 'linear', slope: 0.7, offset: 0.2 }), near, dry, fresh, ...fit] },
  { id: 'eat', considerations: [consider('hunger', inputs.need('hunger'), { kind: 'logistic', mid: 0.3, steepness: 10 }), near, fresh] },
  { id: 'inn', leans: { sociability: 1 }, considerations: [consider('company', inputs.need('company'), { kind: 'linear', slope: 0.8, offset: 0.2 }), near] },
  { id: 'market', leans: { sociability: 1, curiosity: 0.5 }, considerations: [consider('company', inputs.need('company'), { kind: 'linear', slope: 0.8, offset: 0.2 }), near, dry, fresh] },
  { id: 'sleep', considerations: [consider('tired', inputs.need('rest'), { kind: 'linear', slope: 0.8, offset: 0.25 })] },
  { id: 'rest', weight: 0.5, considerations: [consider('tired', inputs.need('rest'), curves.rising), near] },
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
  { kind: 'news', priority: 4, responses: [{ id: 'think', reconsider: true, considerations: [] }] },
];

/** What the body does at an activity (the body's activity ids), and how it is held. */
export type Act = 'idle' | 'talk' | 'hammer' | 'stoke' | 'quench' | 'sit' | 'eat' | 'mend' | 'sleep' | 'tend' | 'fetch' | 'chop';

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

/** The habits of a kind of life, by name (an inhabitant's `day`). */
export const DAYS: Readonly<Record<string, Habits>> = { smith: SMITH_HABITS, household: HOUSEHOLD_HABITS };
