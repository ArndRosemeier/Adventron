/**
 * The clips the hero plays (Actors' library), by what the body does. `HERO_CLIPS` is what
 * `npm run packs` (tools/packs/actors.mjs) copies for the hero: keep it a plain quoted list.
 */
export const HERO_CLIPS = [
  'idle', 'walk', 'swim', 'tread water', 'jump', 'crouch', 'fight stance', 'sword idle',
  'sword slash A', 'sword slash B', 'sword slash C', 'punch jab', 'punch cross', 'shield bash', 'hit to chest', 'eat or drink', 'death',
  'sit down', 'sit', 'stand up', 'spell ready', 'throw',
];

/**
 * The climb: a cycle of two steps (a rung each, left foot and hand, then right) cut out of a ladder take of the CMU
 * motion-capture library by `npm run packs` (tools/packs/actors.mjs, `findClimb` in tools/packs/cutLoop.mjs). The cycle
 * is not played but held at the phase of the paces the limbs take on the rock (app/climbHolds.ts), for the body's sway;
 * `rise` (hip heights the body gains over one cycle) is what the pack step checks the cut against. Keep each entry on
 * one line with plain quoted `clip` and `take`.
 */
export const CLIMB_CUTS = [
  { clip: 'climb', take: 'cmu 14_34', rise: 0.586 },
] as const;

/**
 * The hero's runs: a cycle of two strides cut out of a straight CMU run by `npm run packs` (tools/packs/actors.mjs), on
 * the spot, its seam closed. `speed` is the ground speed (m/s) the cycle shows; the pack's own jog and sprint (stylized)
 * lean forward nearly 30 and 40 degrees, a dive more than a run. Keep each entry on one line with plain quoted `clip` and `take`.
 */
export const HERO_RUNS_CUT = [
  { clip: 'run loop', take: 'cmu 16_46', speed: 3.96 },
] as const;

/**
 * How the run loop's arms swing (degrees; tools/packs/cutLoop.mjs fitArms), measured by pose estimation on a generated
 * side-view reference of a man running (reference/running/run-side-veo.mp4 in the project's files, Veo 3.1): the upper
 * arm against the trunk, forward positive (5th and 95th percentiles: 54 back, 23 forward), the elbow's bend with the arm
 * back and with it forward (about 75 and 106 there; a little more here, the hands at the reference's heights), and
 * `out` to the side so the hands pass clear of the waist. The CMU runner carries the hands high and forward all the
 * time (0.14..0.53 trunk lengths ahead of the hips); fitted, they go from 0.29 behind to 0.69 ahead, 0.19..0.67 up, as
 * the reference's (0.21 behind to 0.66 ahead, 0.19..0.70 up). Keep it on one line.
 */
export const RUN_ARMS = { flex: [-54, 23], elbow: [80, 110], out: 8 } as const;

/** How long sitting down and standing up again take (s): the clips' own lengths (40 and 32 frames at 30 fps). */
export const SIT_DOWN = 40 / 30;
export const STAND_UP = 32 / 30;

/** The clip for each one-shot action (the fight's ids); anyone drawn as an Actors person plays these. */
export const ACTION_CLIPS: Readonly<Record<string, string>> = {
  swing_1h: 'sword slash A', slam: 'sword slash B', punch: 'punch jab', kick: 'shield bash', flinch: 'hit to chest', drink: 'eat or drink', kneel: 'crouch',
  // A spell: the hands held up before the body while it gathers, then an overhand throw lets it go (big enough to
  // read from behind the hero; Actors' 'spell raise' and 'spell cast' barely lift one hand).
  spell_charge: 'spell ready', spell_release: 'throw',
  // A level gained (G3): the hands raised before the body as the ring of light rises round the hero.
  level_up: 'spell ready',
};

/** The ground speed (m/s) each moving clip shows at its own pace. */
export const PACE: Readonly<Record<string, number>> = { walk: 1.4, 'run loop': 3.96, swim: 1.6 };

/**
 * How much of a quicker pace than its own a moving clip takes up in quicker steps (the rest in the stride, the feet
 * sliding a little): 1 all of it, so the feet stay where they come down. The hero runs well quicker than any captured run
 * (5.2 m/s against 3.96), and played that much quicker its legs whirled like a sprinter's; a runner's cadence rises
 * far less than its pace (Arnd chose natural steps over planted feet, 2026-12-02).
 */
export const CADENCE: Readonly<Record<string, number>> = { 'run loop': 0.5 };
