/**
 * The combat log (plan A8, 4d): the fight written down beside the local chat, one line for each blow given and taken,
 * each foe brought down, put to flight or spared, and the hero's own fall; and the blows of those out with the hero and
 * their falls. Only the hero's fights: what is out of their sight is not written down. A line is plain words with the numbers a player reads a fight by. Pure: an event in, a line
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
    // (Brought down by one beside the hero: theirs is the blow named, though the hero shares in it.)
    case 'killed': return { text: `${cap(named(e.who))} ${e.by?.def.proper ? `falls to ${e.by.def.name}` : e.byHero ? 'falls to you' : 'falls'}${e.byHero && e.xp ? ` (${e.xp} experience)` : ''}.`, kind: 'end' };
    // One out with the hero strikes a foe, or is struck by one (blows among the hero's foes are not the hero's fight).
    case 'bitten': {
      if (!e.by.def.proper && !e.who.def.proper) return null;
      const by = cap(named(e.by)), who = named(e.who), kind = e.by.def.proper ? 'mine' : 'theirs';
      if (e.strike.outcome === 'miss') return { text: `${by} missed ${who}.`, kind };
      if (e.strike.outcome === 'block') return { text: `${cap(who)} blocked ${named(e.by)}${e.strike.damage ? ` (${e.strike.damage})` : ''}.`, kind };
      return { text: `${by} ${landed(e.strike.outcome, who, e.strike.damage)}.`, kind };
    }
    case 'felled': return { text: `${cap(named(e.who))} is knocked down by ${named(e.by)}.`, kind: 'end' };
    case 'flee': return { text: `${cap(the(e.who.def.name))} flees.`, kind: 'end' };
    case 'spared': return { text: `You spared ${the(e.who.def.name)}.`, kind: 'end' };
    case 'fallen': return { text: 'You fall.', kind: 'end' };
    case 'routed': return { text: `They are beaten (${e.xp} experience).`, kind: 'end' };
    default: return null;
  }
}

/** A creature as the log names it: someone by their name, else "the ..." of its kind. */
const named = (c: { readonly def: { readonly name: string; readonly proper?: boolean } }) => (c.def.proper ? c.def.name : `the ${c.def.name}`);

const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
