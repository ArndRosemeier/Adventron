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
 * The run loop's arms (degrees; 5th and 95th percentiles over the stride, tools/packs/cutLoop.mjs fitArms): the upper
 * arm's swing against the trunk (forward positive) and the elbow's bend. The CMU runner carries the hands high and
 * forward all the time (0.14..0.53 trunk lengths ahead of the hips, 0.36..0.78 up); a runner seen from the side
 * (a generated reference, reference/running/run-side-veo.mp4 in the project's files, Veo 3.1, measured by pose
 * estimation) swings them from 0.21 behind the hips to 0.66 ahead, 0.19..0.70 up. These ranges were found by search
 * so that the fitted loop's hands go -0.20..0.66 ahead and 0.01..0.83 up, never into the waist. Keep it on one line.
 */
export const RUN_ARMS = { flex: [-40, 20], elbow: [46, 134] } as const;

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
