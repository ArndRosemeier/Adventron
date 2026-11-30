/**
 * What a body does at a spot, by activity: the clips it plays going into it, while at it and coming out of it,
 * and what the hands add on top (a hammer's blows, the bellows' lever, a spoon now and then). Clip names are
 * Actors' (the pack the game ships: `PEOPLE_CLIPS`, src/render/people/clips.ts); times in seconds of the clip.
 * Pure data.
 */

/** How a body is at its spot. */
export type Posture = 'stand' | 'sit' | 'lie' | 'kneel';

/** A stretch of a clip. */
export interface Segment {
  readonly clip: string;
  /** From and to (s; default the whole clip). */
  readonly from?: number;
  readonly to?: number;
  /** Hold its first frame (breathing over it) instead of playing it. */
  readonly hold?: boolean;
}

export interface ActDef {
  /** Going into it (once, in order). */
  readonly enter?: readonly Segment[];
  /** While at it: one of these, chosen per person, played over and over (a loop from a seeded phase). */
  readonly loop: readonly Segment[];
  /** Coming out of it (once, in order). */
  readonly exit?: readonly Segment[];
  /**
   * What the hands do: 'hammer', hammer in the right hand and tongs holding the work in the left while at it (taken up
   * as the body gets there, laid down as it leaves); 'bellows', the right hand working the bellows' lever over the clip.
   */
  readonly arm?: 'hammer' | 'bellows';
  /**
   * The loop's clip played at the pace and reach of a procedural motion laid over it: 'strike', a smith's blows fitted
   * to the work (strike.ts). Without it the clips play as they are: a smith's own captured enter, blows and exit, when
   * there are such clips, take the place of the strike by naming them here and leaving `drive` out.
   */
  readonly drive?: 'strike';
  /** Now and then the arms and head play this clip over the rest (a spoon to the mouth). */
  readonly upper?: string;
  /** The hands rest on the top of what is worked at (`work`: a table at a meal), the right one going up from it with
   * `upper` (a spoon to the mouth) and back down onto it; 'sewing', at work on the table: the left hand holding the
   * work, the right drawing the thread through now and then (up and out to the side, and back down to it). */
  readonly hands?: 'table' | 'sewing';
  /** Its clips may be played as their mirror image (nothing held in one hand that must stay there). */
  readonly mirror?: boolean;
}

const SIT_IN: Segment[] = [{ clip: 'sit down' }];
const SIT_OUT: Segment[] = [{ clip: 'stand up' }];

/** Activities by id and posture ('stand' when the posture has no entry of its own). */
export const ACTS: Readonly<Record<string, Partial<Record<Posture, ActDef>>>> = {
  idle: {
    stand: { loop: [{ clip: 'idle' }, { clip: 'arms folded' }], mirror: true },
    sit: { enter: SIT_IN, loop: [{ clip: 'sit' }], exit: SIT_OUT, mirror: true },
  },
  talk: {
    stand: { loop: [{ clip: 'talk' }], mirror: true },
    sit: { enter: SIT_IN, loop: [{ clip: 'sit and talk' }], exit: SIT_OUT, mirror: true },
  },
  // At the anvil: blows of the hammer, the whole body in them (a chop of an axe in motion capture, fitted to one hand
  // and a smith's timing and reach: strike.ts), the tongs in the left hand holding the work; a moment standing at the
  // anvil after, the hammer and tongs laid down, before walking off.
  hammer: { stand: { loop: [{ clip: 'strike' }], exit: [{ clip: 'idle', to: 1.6 }], arm: 'hammer', drive: 'strike' } },
  // At the forge: the same stance, the right hand working the bellows' lever.
  stoke: { stand: { loop: [{ clip: 'smith' }], arm: 'bellows' } },
  // At the tub: down to the water and up again.
  quench: { stand: { loop: [{ clip: 'pick up' }] } },
  sit: { sit: { enter: SIT_IN, loop: [{ clip: 'sit' }], exit: SIT_OUT, mirror: true } },
  eat: {
    // (The hands come off the table before getting up.)
    sit: { enter: SIT_IN, loop: [{ clip: 'sit' }], exit: [{ clip: 'sit', to: 0.7 }, ...SIT_OUT], upper: 'eat or drink', hands: 'table', mirror: true },
    stand: { loop: [{ clip: 'idle' }], upper: 'eat or drink', mirror: true },
  },
  // Mending at the table, seated: the hands on the work on its top.
  mend: {
    sit: { enter: SIT_IN, loop: [{ clip: 'sit' }], exit: [{ clip: 'sit', to: 0.7 }, ...SIT_OUT], hands: 'sewing' },
    stand: { loop: [{ clip: 'idle' }], mirror: true },
  },
  // Lying down: sat on the bed's edge first, then down on it; up the same way.
  sleep: { lie: { enter: SIT_IN, loop: [{ clip: 'get up from lying', hold: true }], exit: SIT_OUT, mirror: true } },
  // On the knees in the garden: down, the hands at work, up again.
  tend: { kneel: { enter: [{ clip: 'repair (kneeling)', to: 0.75 }], loop: [{ clip: 'repair (kneeling)', from: 0.75, to: 4.3 }], exit: [{ clip: 'repair (kneeling)', from: 4.3 }], mirror: true } },
  fetch: { stand: { loop: [{ clip: 'harvest' }], mirror: true } },
  chop: { stand: { loop: [{ clip: 'chop wood' }] } },
};

/** The activity for an id and posture: its own entry for the posture, else standing, else idle. */
export function actOf(id: string, posture: Posture): { def: ActDef; posture: Posture } {
  const a = ACTS[id] ?? ACTS.idle;
  if (a[posture]) return { def: a[posture]!, posture };
  const p = (Object.keys(a) as Posture[])[0];
  return { def: a[p]!, posture: p };
}

/** Every clip the activities play. */
export function actClips(): string[] {
  const s = new Set<string>();
  for (const by of Object.values(ACTS)) for (const d of Object.values(by)) {
    for (const g of [...(d!.enter ?? []), ...d!.loop, ...(d!.exit ?? [])]) s.add(g.clip);
    if (d!.upper) s.add(d!.upper);
  }
  return [...s];
}
