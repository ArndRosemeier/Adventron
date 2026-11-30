/**
 * The clips the land's people play (Actors' library): the motion-capture takes their walking is matched from
 * (Actors 0.38's "Motion matching" category, root motion kept: starts, stops, turns on the spot, pivots, walks
 * backwards and sideways, a little running) and what they do at the places of their day (acts.ts).
 * `PEOPLE_CLIPS` and `PEOPLE_CUTS` are what `npm run packs` (tools/packs/actors.mjs) copies for them: keep them plain
 * quoted lists, one cut a line.
 */

/** Every clip of the pack the people play (the walks, then what they do at places). */
export const PEOPLE_CLIPS = [
  'locomotion 69_01', 'locomotion 69_06', 'locomotion 69_12', 'locomotion 69_13', 'locomotion 69_14', 'locomotion 69_16',
  'locomotion 69_17', 'locomotion 69_18', 'locomotion 69_19', 'locomotion 69_20', 'locomotion 69_24', 'locomotion 69_28',
  'locomotion 69_31', 'locomotion 69_34', 'locomotion 69_42', 'locomotion 16_17', 'locomotion 16_19', 'locomotion 16_33',
  'locomotion 16_34', 'locomotion 16_08', 'locomotion 16_57', 'locomotion 16_41', 'locomotion 16_43', 'locomotion 16_35',
  'locomotion 143_03', 'locomotion 143_02', 'locomotion 143_04', 'locomotion 09_12', 'locomotion 40_02', 'locomotion 41_02',
  'turn left 90', 'turn right 90', 'turn left 180', 'turn right 180', 'pivot left', 'pivot right',
  'idle', 'arms folded', 'talk', 'sit', 'sit and talk', 'sit down', 'stand up', 'get up from lying', 'eat or drink',
  'pick up', 'harvest', 'repair (kneeling)', 'chop wood',
];

/** The locomotion takes and the turns on the spot: the motion database's walking. */
export const PEOPLE_WALKS = PEOPLE_CLIPS.filter((c) => c.startsWith('locomotion ') || c.startsWith('turn ') || c.startsWith('pivot '));

/**
 * Cut out of CMU takes by `npm run packs` (tools/packs/actors.mjs): the smith's stance at his anvil, bent a little over
 * the work, the left hand holding it, from a take of a man hammering a nail at a bench (CMU 62_07, frames 64 to 184,
 * the seam closed over the loop). The hammer's strokes themselves are put on the right arm (arm.ts):
 * the take's own taps are a few centimetres, too small to read as smithing.
 */
export const PEOPLE_CUTS = [
  { clip: 'smith', take: 'cmu 62_07', from: 64, to: 184 },
] as const;
