/**
 * A person's voice (plan 3d): their temperament, read from their traits, and the lines they say at a moment, their
 * own first, then their temperament's shared ones. Pure.
 */
import { fillSlots } from '@futuremagic/barks';
import type { InhabitantDef, SayWhen, TalkDef, Temper } from '../../setting/contract';
import { temperOf } from '../cast';

/** The temperament Conversations knows each by (its five), for how its turn policy treats them. */
const CONVERSATIONS: Readonly<Record<Temper, 'warm' | 'reserved' | 'curious' | 'dry' | 'lively'>> = {
  warm: 'warm', merry: 'lively', brash: 'lively', gruff: 'dry', shy: 'reserved', calm: 'reserved', fretful: 'curious',
};

/** The way someone talks, from their nature (the same reading the cast's manners are written from). */
export const temperamentOf = (traits: InhabitantDef['traits']): Temper => temperOf(traits);

/** Their temperament as Conversations names it. */
export const conversationTemperament = (traits: InhabitantDef['traits']) => CONVERSATIONS[temperOf(traits)];

/** The lines `def` says at `moment`: their own, else their temperament's, else none. */
export function linesOf(talk: TalkDef, def: Pick<InhabitantDef, 'traits' | 'voice'>, moment: SayWhen): readonly string[] {
  const own = def.voice?.says[moment];
  if (own?.length) return own;
  if (moment === 'musing' && def.voice?.sayings.length) return def.voice.sayings;
  return talk.lines[temperamentOf(def.traits)][moment] ?? [];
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
  return filled.replace(/,?\s*\{\w+\}/g, '').replace(/^\s*[.!?]\s*/, '').replace(/^\s*$/, 'Hm.').replace(/^./, (c) => c.toUpperCase());
}
