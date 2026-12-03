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
  'locomotion 104_10', 'locomotion 104_08', 'locomotion 127_04', 'locomotion 139_13',
  'jog start', 'walk to run', 'run turn back right', 'run turn back left',
  'turn left 90', 'turn right 90', 'turn left 180', 'turn right 180', 'pivot left', 'pivot right',
  'idle', 'arms folded', 'talk', 'sit', 'sit and talk', 'sit down', 'stand up', 'get up from lying', 'eat or drink',
  'pick up', 'harvest', 'repair (kneeling)', 'chop wood', 'sword slash A', 'sword slash B',
];

/** The locomotion takes and the turns on the spot: the motion database's walking. */
export const PEOPLE_WALKS = PEOPLE_CLIPS.filter((c) => c.startsWith('locomotion ') || c.startsWith('turn ') || c.startsWith('pivot '));

/**
 * Cut out of CMU takes by `npm run packs` (tools/packs/actors.mjs), the seams closed over the loops: the smith's stance
 * at his forge, bent a little over the work, from a take of a man hammering a nail at a bench (CMU 62_07, frames 64 to
 * 184); and one blow of an axe from a take of a man chopping wood (CMU 80_71, the cut finds its loop between frames
 * 140 and 180), the whole body in it, which strike.ts fits to a smith's one-handed blow at the anvil.
 */
export const PEOPLE_CUTS = [
  { clip: 'smith', take: 'cmu 62_07', from: 64, to: 184 },
  { clip: 'strike', take: 'cmu 80_71', from: 140, to: 180 },
] as const;

/**
 * Walking loops cut by `npm run packs` out of straight CMU walks (tools/packs/actors.mjs): one gait cycle each, its seam
 * closed, walking on (the travel kept), at a slow, an ordinary and a brisk pace (m/s, for the reference body); `rate` plays a cut quicker than captured
 * (the hasty walk of someone in a hurry: no capture walks that fast). The
 * takes above walk straight for a second or two at most, so without these a long walk was matched from the first half
 * second of one take, then of its mirror image, over and over (a jump every half second). One cut a line.
 */
export const PEOPLE_WALKS_CUT = [
  { clip: 'walk loop slow', take: 'cmu 49_01', pace: 0.84 },
  { clip: 'walk loop', take: 'cmu 16_15', pace: 1.06 },
  { clip: 'walk loop on', take: 'cmu 35_03', pace: 1.15 },
  { clip: 'walk loop steady', take: 'cmu 16_31', pace: 1.21 },
  { clip: 'walk loop firm', take: 'cmu 38_01', pace: 1.34 },
  { clip: 'walk loop brisk', take: 'cmu 43_01', pace: 1.37 },
  { clip: 'walk loop quick', take: 'cmu 39_01', pace: 1.55 },
  { clip: 'walk loop hasty', take: 'cmu 39_01', pace: 1.86, rate: 1.2 },
] as const;

