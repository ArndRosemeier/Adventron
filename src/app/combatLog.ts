/**
 * The combat log (plan A8, 4d): the fight written down beside the local chat, one line for each blow given and taken,
 * each foe brought down, put to flight or spared, and the hero's own fall. Only the hero's fights: what is out of their
 * sight is not written down. A line is plain words with the numbers a player reads a fight by. Pure: an event in, a line
 * out (or none).
 */
import type { FightCue } from './encounter';

/** A line of the combat log: the hero's own doing (`mine`), done to them (`theirs`), or what came of it (`end`). */
export interface CombatLine {
  readonly text: string;
  readonly kind: 'mine' | 'theirs' | 'end';
}

/** A blow that landed, on `whom`: a hit, or a hard one. */
const landed = (outcome: string, whom: string, damage: number) => (outcome === 'crit' ? `struck ${whom} hard for ${damage}` : `hit ${whom} for ${damage}`);

/** The line for fight event `e`, or null when it is not one to write down. `ability`: an ability's name by id. */
export function combatLine(e: FightCue, ability: (id: string) => string | undefined): CombatLine | null {
  const the = (n: string) => `the ${n}`;
  switch (e.kind) {
    case 'struck': {
      const by = ability(e.ability), foe = the(e.who.def.name);
      const what = by ? `Your ${by.toLowerCase()}` : 'You';
      if (e.strike.outcome === 'miss') return { text: `${what} missed ${foe}.`, kind: 'mine' };
      if (e.strike.outcome === 'block') return { text: `${cap(foe)} blocked ${by ? `your ${by.toLowerCase()}` : 'you'}${e.strike.damage ? ` (${e.strike.damage})` : ''}.`, kind: 'mine' };
      return { text: `${what} ${landed(e.strike.outcome, foe, e.strike.damage)}.`, kind: 'mine' };
    }
    case 'hurt': {
      const foe = the(e.by.def.name), Foe = cap(foe);
      if (e.strike.outcome === 'miss') return { text: `${Foe} missed you.`, kind: 'theirs' };
      if (e.strike.outcome === 'block') return { text: `You blocked ${foe}${e.strike.damage ? ` (${e.strike.damage})` : ''}.`, kind: 'theirs' };
      return { text: `${Foe} ${landed(e.strike.outcome, 'you', e.strike.damage)}.`, kind: 'theirs' };
    }
    case 'heal': return { text: `You recovered ${e.amount}.`, kind: 'mine' };
    case 'killed': return { text: `${cap(the(e.who.def.name))} ${e.byHero ? 'falls to you' : 'falls'}${e.byHero && e.xp ? ` (${e.xp} experience)` : ''}.`, kind: 'end' };
    case 'flee': return { text: `${cap(the(e.who.def.name))} flees.`, kind: 'end' };
    case 'spared': return { text: `You spared ${the(e.who.def.name)}.`, kind: 'end' };
    case 'fallen': return { text: 'You fall.', kind: 'end' };
    default: return null;
  }
}

const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
