/**
 * What a moment is to a person, as flat facts for the bark rules (@futuremagic/barks; plan 3d): what prompts them
 * (`cue`), what they do and where, the hour and the weather on them, how they feel (mood and the strongest feeling),
 * what they believe (foes or a fight near, someone dear in trouble), and who is before them (known or a stranger, how
 * well liked). Only what they could know: the foes are those they believe in, not those there are. Pure.
 */
import type { Facts } from '@futuremagic/barks';
import type { Society } from '../society';
import { temperamentOf } from './voice';

/** What prompts a bark: now and then (`tick`), someone passing near (`pass`), a greeting that stopped them (`greet`). */
export type Cue = 'tick' | 'pass' | 'greet';

/** Raining from this much on a person in the open. */
export const RAINING = 0.25;
/** Fresh enough to fear (game minutes): word of foes this old still frightens. */
const DANGER_FRESH = 6 * 60, FIGHT_FRESH = 60;
/** Acts that are work with the hands. */
const WORK = new Set(['hammer', 'stoke', 'quench', 'mend', 'tend', 'chop', 'fetch']);
/** Ties that make someone dear. */
const DEAR = new Set(['kin', 'household', 'spouse', 'daughter', 'son', 'father', 'mother', 'friend', 'sweetheart']);

/** The part of the day at game minute `t`. */
export function partOfDay(t: number): 'night' | 'morning' | 'day' | 'evening' {
  const h = ((t / 60) % 24 + 24) % 24;
  return h < 5 || h >= 22 ? 'night' : h < 10 ? 'morning' : h < 18 ? 'day' : 'evening';
}

/** The facts of person `id` at game minute `t`, prompted by `cue`, with `near` (a person's id, or `hero`) before them. */
export function factsOf(s: Society, id: string, t: number, cue: Cue, near?: string): Facts {
  const r = s.residents.get(id);
  if (!r) return { cue };
  const w = s.whereabouts(id, t);
  const spot = s.placeOf(w.view.place);
  const outdoors = w.walking || spot.inside === undefined;
  const affect = s.community.affect(id, t);
  const strongest = affect.feelings[0];
  const town = r.def.home.town;
  // Danger as they believe it: foes seen near the town lately, or a fight they know of within the hour.
  const foes = s.community.beliefs(id, { predicate: 'foes_at' }, t)
    .filter((b) => b.atom.args.place === town && t - b.aboutTime < DANGER_FRESH && b.atom.polarity !== false)
    .map((b) => String(b.atom.args.foe));
  const fights = s.community.beliefs(id, { predicate: 'fight_at' }, t).filter((b) => t - b.aboutTime < FIGHT_FRESH && b.atom.polarity !== false);
  const dear = s.community.relations(id, t).filter((v) => v.ties.some((x) => DEAR.has(x))).map((v) => v.other);
  const dearInFight = fights.find((b) => dear.includes(String(b.atom.args.who)));
  const facts: Record<string, Facts[string]> = {
    cue, who: id, temperament: temperamentOf(r.def.traits), tags: r.def.tags,
    activity: w.activity, act: w.act, walking: w.walking, outdoors, working: WORK.has(w.act),
    part: partOfDay(t), dark: s.world.light(t) < 0.25,
    raining: outdoors && s.world.rain(w.x, w.z, t) >= RAINING,
    pleasure: affect.mood.pleasure, arousal: affect.mood.arousal, dominance: affect.mood.dominance, mood: affect.label,
    tired: w.view.needs.rest ?? 0, hungry: w.view.needs.hunger ?? 0,
    foes, danger: foes.length > 0 || fights.length > 0,
  };
  if (strongest) { facts.feeling = strongest.kind; facts.feelingStrength = strongest.intensity; }
  if (dearInFight) facts.worriedFor = String(dearInFight.atom.args.who);
  const asking = s.askingAbout(id, t);
  if (asking) { facts.askingFor = asking.who; facts.foes = [asking.by]; }
  if (near) {
    const rel = s.community.relation(id, near, t);
    const known = !!rel && (rel.familiarity > 0.05 || rel.ties.length > 0);
    facts.near = near;
    facts.nearKnown = known;
    facts.nearLiking = rel?.liking ?? 0;
    facts.nearDear = !!rel && rel.ties.some((x) => DEAR.has(x));
  }
  return facts;
}
