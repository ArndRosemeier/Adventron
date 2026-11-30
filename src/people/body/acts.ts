/**
 * What a body does at a spot, by activity: the clips it plays going into it, while at it and coming out of it,
 * and what the hands add on top (a hammer's strokes, the bellows' lever, a spoon now and then). Clip names are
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
  /** What the right arm does over the clip. */
  readonly arm?: 'hammer' | 'bellows';
  /** Now and then the arms and head play this clip over the rest (a spoon to the mouth). */
  readonly upper?: string;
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
  // At the anvil: the smith's stance over his work (a cut of a CMU take), the hammer's strokes put on the right arm.
  hammer: { stand: { loop: [{ clip: 'smith' }], arm: 'hammer' } },
  // At the forge: the same stance, the right hand working the bellows' lever.
  stoke: { stand: { loop: [{ clip: 'smith' }], arm: 'bellows' } },
  // At the tub: down to the water and up again.
  quench: { stand: { loop: [{ clip: 'pick up' }] } },
  sit: { sit: { enter: SIT_IN, loop: [{ clip: 'sit' }], exit: SIT_OUT, mirror: true } },
  eat: {
    sit: { enter: SIT_IN, loop: [{ clip: 'sit' }], exit: SIT_OUT, upper: 'eat or drink', mirror: true },
    stand: { loop: [{ clip: 'idle' }], upper: 'eat or drink', mirror: true },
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
