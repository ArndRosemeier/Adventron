/**
 * A person's voice (plan 3d): their temperament, read from their traits, and the lines they say at a moment, their
 * own first, then their temperament's shared ones. Pure.
 */
import { fillSlots } from '@futuremagic/barks';
import type { InhabitantDef, LineFit, Moment, SayWhen, TalkDef, Temper } from '../../setting/contract';
import { temperOf } from '../cast';

/** The temperament Conversations knows each by (its five), for how its turn policy treats them. */
const CONVERSATIONS: Readonly<Record<Temper, 'warm' | 'reserved' | 'curious' | 'dry' | 'lively'>> = {
  warm: 'warm', merry: 'lively', brash: 'lively', gruff: 'dry', shy: 'reserved', calm: 'reserved', fretful: 'curious',
};

/** The way someone talks, from their nature (the same reading the cast's manners are written from). */
export const temperamentOf = (traits: InhabitantDef['traits']): Temper => temperOf(traits);

/** Their temperament as Conversations names it. */
export const conversationTemperament = (traits: InhabitantDef['traits']) => CONVERSATIONS[temperOf(traits)];

/**
 * The lines `def` says at `moment` that `passes` lets through: their own, else (for musing) their sayings, else their
 * temperament's, else none.
 */
export function linesOf(talk: TalkDef, def: Pick<InhabitantDef, 'traits' | 'voice'>, moment: SayWhen, passes?: (line: string) => boolean): readonly string[] {
  const sources = [def.voice?.says[moment], moment === 'musing' ? def.voice?.sayings : undefined, talk.lines[temperamentOf(def.traits)][moment]];
  for (const lines of sources) {
    const kept = passes ? (lines ?? []).filter(passes) : lines ?? [];
    if (kept.length) return kept;
  }
  return [];
}

const compiled = new WeakMap<LineFit, RegExp>();
const wordsOf = (f: LineFit): RegExp => { let r = compiled.get(f); if (!r) compiled.set(f, r = new RegExp(f.words, 'i')); return r; };

/** Whether `line` may be said at moment `m`: every claim its words make about the hour, the rain and who is out of doors holds. */
export function fitsMoment(line: string, fits: readonly LineFit[] | undefined, m: Moment): boolean {
  for (const f of fits ?? []) {
    if (!wordsOf(f).test(line)) continue;
    if (f.hours) {
      const [from, to] = f.hours;
      if (from <= to ? m.hour < from || m.hour >= to : m.hour < from && m.hour >= to) return false;
    }
    if (f.wet !== undefined && f.wet !== m.wet) return false;
    if (f.outdoors !== undefined && f.outdoors !== m.outdoors) return false;
    if (f.toOutdoors !== undefined && m.toOutdoors !== undefined && f.toOutdoors !== m.toOutdoors) return false;
    if (f.inn !== undefined && f.inn !== m.inn) return false;
  }
  return true;
}

/** Slot values for a line: whom it is to, about, where. */
export interface Slots {
  readonly them?: string;
  readonly who?: string;
  readonly place?: string;
  readonly foe?: string;
  readonly thing?: string;
}

/** A line with its slots filled; a slot with no value drops its sentence's address (`{them}.` alone becomes "Hm."). */
export function spoken(line: string, slots: Slots): string {
  const filled = fillSlots(line, slots as Record<string, string | undefined>);
  // A line for someone named, said with no one to name: leave the address out ("Morning, {them}!" -> "Morning!").
  // ("{them}, my dear!" -> "My dear!"; "{them}." alone -> "Hm.")
  return filled.replace(/^\s*\{\w+\}\s*[,!.?]?\s*/, '').replace(/,?\s*\{\w+\}/g, '').replace(/(?<!\.)\.\.(?!\.)/g, '.').replace(/^\s*$/, 'Hm.').replace(/^./, (c) => c.toUpperCase());
}
