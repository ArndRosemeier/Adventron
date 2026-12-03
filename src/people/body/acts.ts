/**
 * What a body does at a spot, by activity (the act library, @futuremagic/body): the clips it plays going into it,
 * while at it and coming out of it, what it holds (things of tools.ts, by id) and what the hands add on top (a hammer's
 * blows, a spoon now and then). The acts share their parts (sitting down and standing up, kneeling, the hands at work
 * on a top), so many activities play the same few clips; an activity with no entry of its own is played as the one it
 * is `ACT_LIKE`, else idle. Clip names are Actors' (the pack the game ships: `PEOPLE_CLIPS`, src/render/people/clips.ts);
 * times in seconds of the clip. Pure data.
 */
import { type ActDef, type ActLibrary, type Posture, type Segment, libraryClips, resolveAct } from '@futuremagic/body';

export type { ActDef, Holds, Posture, Segment } from '@futuremagic/body';

/** The procedural motions an act's loop may be driven by: 'strike', a smith's blows fitted to the work (strike.ts). */
export type Drive = 'strike';
/** What the hands do on the top worked at: 'table', resting on it, the right going up with `upper` (a spoon to the
 * mouth) and back; 'sewing', the left holding the work, the right drawing the thread through now and then. */
export type Hands = 'table' | 'sewing';

/** The shared parts of the acts. */
const SIT_IN: Segment[] = [{ clip: 'sit down' }];
const SIT_OUT: Segment[] = [{ clip: 'stand up' }];
/** (The hands come off the table before getting up.) */
const TABLE_OUT: Segment[] = [{ clip: 'sit', to: 0.7 }, ...SIT_OUT];
const STAND: Segment[] = [{ clip: 'idle' }];
/** A moment standing, as something is taken up from where it lies, and again as it is laid back there. */
const A_MOMENT: Segment[] = [{ clip: 'idle', to: 1 }];
const KNEEL_IN: Segment[] = [{ clip: 'repair (kneeling)', to: 0.75 }];
const KNEEL_AT: Segment[] = [{ clip: 'repair (kneeling)', from: 0.75, to: 4.3 }];
const KNEEL_OUT: Segment[] = [{ clip: 'repair (kneeling)', from: 4.3 }];
/** Bent over a bench, the hands at work on it (cut from a take of a man at a bench: 'smith'). */
const AT_BENCH = { loop: STAND, upper: 'smith', upperRest: [0.3, 1.5] } as const;
const FORGE_TOOLS = { take: 0.5, lay: 0.6 };
/** Seated at a table: down onto the seat, the hands on the top, up again. */
const AT_TABLE = (o: Partial<ActDef> = {}): ActDef => ({ enter: SIT_IN, loop: [{ clip: 'sit' }], exit: TABLE_OUT, hands: 'table', mirror: true, ...o });
/** On the knees, the hands at work before them. */
const KNEELING = (o: Partial<ActDef> = {}): ActDef => ({ enter: KNEEL_IN, loop: KNEEL_AT, exit: KNEEL_OUT, mirror: true, ...o });

/** The smith's hammer and tongs, lying on the anvil (tools.ts) when not in hand. */
const SMITHING = { right: 'hammer', left: 'tongs', rests: 'anvil' } as const;
/** The forge's tongs, lying on its hearth's edge. */
const STOKING = { left: 'tongs', rests: 'forge' } as const;

/** Activities by id and posture ('stand' when the posture has no entry of its own). */
export const ACTS: ActLibrary = {
  idle: {
    stand: { loop: [{ clip: 'idle' }, { clip: 'arms folded' }], mirror: true },
    sit: { enter: SIT_IN, loop: [{ clip: 'sit' }], exit: SIT_OUT, mirror: true },
  },
  // Talking, then listening a while (player.ts LOOP_STAY): nobody talks with the hands for the whole of an hour.
  talk: {
    stand: { loop: [{ clip: 'talk' }, { clip: 'idle' }], mirror: true },
    sit: { enter: SIT_IN, loop: [{ clip: 'sit and talk' }, { clip: 'sit' }], exit: SIT_OUT, mirror: true },
  },
  // At the anvil: blows of the hammer, the whole body in them (a chop of an axe in motion capture, fitted to one hand
  // and a smith's timing and reach: strike.ts), the tongs in the left hand holding the work; a moment standing at the
  // anvil after, the hammer and tongs laid down, before walking off. Both lie on the anvil (tools.ts) when not in hand.
  // With the smith's own capture (a smith at his anvil, tools/packs/forge.mjs): he steps up with his hammer and tongs and
  // takes the work up onto the face (the tools taken up from it as his hands come down to it), strikes heavy and light
  // blows with now and then a pause to look the work over, and steps back as he lays them down.
  hammer: {
    stand: {
      loop: [{ clip: 'strike' }], exit: [{ clip: 'idle', to: 1.6 }], hold: SMITHING, drive: 'strike',
      captured: { enter: [{ clip: 'forge hammer in' }], loop: [{ clip: 'forge hammer' }], exit: [{ clip: 'forge hammer out' }], hold: SMITHING, tools: { take: 1.35, lay: 0.5 } },
    },
  },
  // At the forge, facing the hearth, the tongs taken up from its edge: the arms at work in the fire over and over (the
  // bench work's hands). With the smith's own capture (tools/packs/forge.mjs): the iron in the tongs pushed into the
  // fire, held there, drawn out and looked over, a crouch to look into the fire, a rest; he stands back from the spot
  // for the step in.
  stoke: {
    stand: {
      enter: A_MOMENT, ...AT_BENCH, exit: A_MOMENT, hold: STOKING, tools: FORGE_TOOLS,
      captured: { enter: A_MOMENT, loop: [{ clip: 'forge heat' }], exit: A_MOMENT, hold: STOKING, tools: FORGE_TOOLS, back: 0.2 },
    },
  },
  // At the tub: down to the water and up again.
  quench: { stand: { loop: [{ clip: 'pick up' }] } },
  sit: { sit: { enter: SIT_IN, loop: [{ clip: 'sit' }], exit: SIT_OUT, mirror: true } },
  eat: {
    sit: AT_TABLE({ upper: 'eat or drink' }),
    stand: { loop: STAND, upper: 'eat or drink', mirror: true },
  },
  // A mug in hand, at a table or standing at the bar.
  drink: {
    sit: AT_TABLE({ upper: 'eat or drink', upperRest: [6, 16], hold: { right: 'mug' }, mirror: false }),
    stand: { loop: STAND, upper: 'eat or drink', upperRest: [6, 16], hold: { right: 'mug' } },
  },
  // Mending at the table, seated: the hands on the work on its top.
  mend: {
    sit: AT_TABLE({ hands: 'sewing', mirror: false }),
    stand: { loop: [{ clip: 'idle' }], mirror: true },
  },
  // Lying down: sat on the bed's edge first, then down on it; up the same way.
  sleep: { lie: { enter: SIT_IN, loop: [{ clip: 'get up from lying', hold: true }], exit: SIT_OUT, mirror: true } },
  // On the knees in the garden: down, the hands at work, up again.
  tend: { kneel: KNEELING() },
  // Held by raiders: down on the knees by their stake, and kept there, still (the hands low, tied).
  bound: { kneel: { enter: KNEEL_IN, loop: [{ clip: 'repair (kneeling)', from: 0.75, to: 0.8, hold: true }], exit: KNEEL_OUT, mirror: false, hands: 'bound', hold: { right: 'bonds', left: 'bonds.left' } } },
  // On the knees at a tub or the floor, a brush in hand.
  scrub: { kneel: KNEELING({ hold: { right: 'brush' }, mirror: false }) },
  fetch: { stand: { loop: [{ clip: 'harvest' }], mirror: true } },
  // At the well: standing at its side, a jug in hand, now and then bending to the rope and the bucket.
  draw: { stand: { loop: STAND, upper: 'pick up', upperRest: [3, 8], hold: { right: 'jug' } } },
  // Gathering into a basket on the arm.
  gather: { stand: { loop: [{ clip: 'harvest' }], hold: { left: 'basket' } } },
  chop: { stand: { loop: [{ clip: 'chop wood' }], hold: { right: 'axe' } } },
  // Bent over a bench or a counter, the hands at work on it: kneading, cutting, a carpenter's or a cobbler's work.
  bench: { stand: { ...AT_BENCH, mirror: true } },
  // Fighting beside the hero (sim/allies.ts), at close quarters with a foe: a hatchet in the right hand, blow after blow
  // (Actors' one-handed slashes, the hero's own). On the way to the foe the body runs as anyone does.
  fight: { stand: { loop: [{ clip: 'sword slash A' }, { clip: 'sword slash B' }], hold: { right: 'axe' } } },
  // A broom swept over the floor before the body, its foot swung from side to side (tools.ts `swing`).
  sweep: { stand: { loop: STAND, hold: { right: 'broom' } } },
  // Behind a counter or at a table with a jug, pouring now and then.
  serve: { stand: { loop: STAND, upper: 'pick up', upperRest: [5, 12], hold: { right: 'jug' } } },
};

/**
 * Activities played as another: the work and chores of the trades the land's people follow, with what they are like.
 * (An activity named nowhere is played standing about: idle.)
 */
export const ACT_LIKE: Readonly<Record<string, string>> = {
  knead: 'bench', bake: 'bench', carve: 'bench', cobble: 'bench', cooper: 'bench', write: 'bench', weave: 'bench', cook: 'bench', wash: 'scrub',
  dig: 'tend', weed: 'tend', plant: 'tend', harvest: 'gather', pick: 'gather', forage: 'gather', clean: 'sweep', pour: 'serve',
  rest: 'sit', wait: 'idle', watch: 'idle', pray: 'idle', inn: 'drink', market: 'talk', greet: 'talk',
};

/**
 * The activity for an id and posture: its own entry for the posture, else standing; what it is like, else idle; its
 * captured form when `has` (whether the database has a clip) says every clip of that is there.
 */
export function actOf(id: string, posture: Posture, has?: (clip: string) => boolean): { def: ActDef; posture: Posture } {
  return resolveAct(ACTS, id, posture, { like: ACT_LIKE, ...(has ? { has } : {}) });
}

/** Every clip the activities play. */
export function actClips(): string[] {
  return libraryClips(ACTS);
}
