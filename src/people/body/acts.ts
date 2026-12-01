/**
 * What a body does at a spot, by activity: the clips it plays going into it, while at it and coming out of it,
 * and what the hands add on top (a hammer's blows, the forge's tongs, a spoon now and then). Clip names are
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
   * from the anvil as the body gets there, laid down on it as it leaves); 'tongs', the forge's tongs in the left (taken
   * up from the hearth's edge and laid down there: tools.ts).
   */
  readonly arm?: 'hammer' | 'tongs';
  /** The body stands this far further back from its spot than the spot says (m): a captured stance that steps in to the work. */
  readonly back?: number;
  /**
   * The loop's clip played at the pace and reach of a procedural motion laid over it: 'strike', a smith's blows fitted
   * to the work (strike.ts). Without it the clips play as they are: a smith's own captured enter, blows and exit, when
   * there are such clips, take the place of the strike by naming them here and leaving `drive` out.
   */
  readonly drive?: 'strike';
  /** Now and then the arms and head play this clip over the rest (a spoon to the mouth). */
  readonly upper?: string;
  /** How long between plays of `upper` (s, least and most; else 4 to 11). */
  readonly upperRest?: readonly [number, number];
  /** The hands rest on the top of what is worked at (`work`: a table at a meal), the right one going up from it with
   * `upper` (a spoon to the mouth) and back down onto it; 'sewing', at work on the table: the left hand holding the
   * work, the right drawing the thread through now and then (up and out to the side, and back down to it). */
  readonly hands?: 'table' | 'sewing';
  /** Its clips may be played as their mirror image (nothing held in one hand that must stay there). */
  readonly mirror?: boolean;
  /**
   * The act as the smith's own motion capture plays it (tools/packs/forge.mjs: Arnd's private clips, in a build that has
   * them): played instead of this one when the database has every clip it names.
   */
  readonly captured?: ActDef;
  /**
   * When the hands are at the hammer and tongs lying on the anvil (s into the way in, taking them up; s into the way
   * out, laying them down): a captured way in and out has its own moment for it.
   */
  readonly tools?: { readonly take: number; readonly lay: number };
}

/** At the forge: standing a moment as the tongs are taken up from its edge, and again as they are laid back there. */
const FORGE_IN: Segment[] = [{ clip: 'idle', to: 1 }], FORGE_OUT: Segment[] = [{ clip: 'idle', to: 1 }];
const FORGE_TOOLS = { take: 0.5, lay: 0.6 };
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
  // With the smith's own capture (a smith at his anvil, tools/packs/forge.mjs): he steps up with his hammer and tongs and
  // takes the work up onto the face (the tools taken up from it as his hands come down to it), strikes heavy and light
  // blows with now and then a pause to look the work over, and steps back as he lays them down.
  hammer: {
    stand: {
      loop: [{ clip: 'strike' }], exit: [{ clip: 'idle', to: 1.6 }], arm: 'hammer', drive: 'strike',
      captured: { enter: [{ clip: 'forge hammer in' }], loop: [{ clip: 'forge hammer' }], exit: [{ clip: 'forge hammer out' }], arm: 'hammer', tools: { take: 1.35, lay: 0.5 } },
    },
  },
  // At the forge, facing the hearth, the tongs taken up from its edge: the arms at work in the fire over and over (the
  // bench work's hands, cut from a take of a man at a bench, 'smith'). With the smith's own capture (tools/packs/forge.mjs): the iron in the tongs pushed into the fire, held there, drawn out and
  // looked over, a crouch to look into the fire, a rest; he stands back from the spot for the step in.
  stoke: {
    stand: {
      enter: FORGE_IN, loop: [{ clip: 'idle' }], upper: 'smith', upperRest: [0.3, 1.5], exit: FORGE_OUT, arm: 'tongs', tools: FORGE_TOOLS,
      captured: { enter: FORGE_IN, loop: [{ clip: 'forge heat' }], exit: FORGE_OUT, arm: 'tongs', tools: FORGE_TOOLS, back: 0.2 },
    },
  },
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

/**
 * The activity for an id and posture: its own entry for the posture, else standing, else idle; its captured form when
 * `has` (whether the database has a clip) says every clip of that is there.
 */
export function actOf(id: string, posture: Posture, has?: (clip: string) => boolean): { def: ActDef; posture: Posture } {
  const a = ACTS[id] ?? ACTS.idle;
  const p = a[posture] ? posture : (Object.keys(a) as Posture[])[0];
  const def = a[p]!, c = def.captured;
  return { def: c && has && segmentsOf(c).every((g) => has(g.clip)) ? c : def, posture: p };
}

/** Every segment an act plays. */
function segmentsOf(d: ActDef): Segment[] {
  return [...(d.enter ?? []), ...d.loop, ...(d.exit ?? [])];
}

/** Every clip the activities play. */
export function actClips(): string[] {
  const s = new Set<string>();
  for (const by of Object.values(ACTS)) for (const d of Object.values(by)) {
    for (const g of segmentsOf(d!)) s.add(g.clip);
    if (d!.upper) s.add(d!.upper);
  }
  return [...s];
}
