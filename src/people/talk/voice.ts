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
  return linesFrom(talk, def, moment, passes)[0] ?? [];
}

/** Every source of `def`'s lines at `moment` that `passes` leaves something of, in the order `linesOf` prefers them. */
export function linesFrom(talk: TalkDef, def: Pick<InhabitantDef, 'traits' | 'voice'>, moment: SayWhen, passes?: (line: string) => boolean): (readonly string[])[] {
  const sources = [def.voice?.says[moment], moment === 'musing' ? def.voice?.sayings : undefined, talk.lines[temperamentOf(def.traits)][moment]];
  const out: (readonly string[])[] = [];
  for (const lines of sources) {
    const kept = passes ? (lines ?? []).filter(passes) : lines ?? [];
    if (kept.length) out.push(kept);
  }
  return out;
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
  /** Which way (a quarter: "east") and how far ("a short walk"), pointing someone the way. */
  readonly way?: string;
  readonly far?: string;
}

/** A line with its slots filled; a slot with no value drops its sentence's address (`{them}.` alone becomes "Hm."). */
export function spoken(line: string, slots: Slots): string {
  // A slot written capitalised opens a sentence ("{Way}." -> "East."): the value capitalised.
  const all: Record<string, string | undefined> = { ...slots };
  for (const [k, v] of Object.entries(slots)) if (typeof v === 'string' && v) all[k[0].toUpperCase() + k.slice(1)] = v[0].toUpperCase() + v.slice(1);
  const filled = fillSlots(line, all);
  // A line for someone named, said with no one to name: leave the address out ("Morning, {them}!" -> "Morning!").
  // ("{them}, my dear!" -> "My dear!"; "{them}." alone -> "Hm.")
  return filled.replace(/\b(?:there's|here's|it's|that's|oh|ah)\s+\{them\}\s*[,!.?]?\s*/gi, '').replace(/^\s*\{\w+\}\s*[,!.?]?\s*/, '').replace(/,?\s*\{\w+\}/g, '').replace(/(?<!\.)\.\.(?!\.)/g, '.').replace(/([?!])\.(?!\.)/g, '$1').replace(/^\s*$/, 'Hm.').replace(/^./, (c) => c.toUpperCase()).replace(/([.!?] )([a-z])/g, (_, a: string, c: string) => a + c.toUpperCase());
}
