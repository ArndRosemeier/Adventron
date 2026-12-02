/**
 * The body of a person (plan step 2f): engine-neutral and pure, so it runs in workers, tests and checks. The game
 * says where a person is and what they want or do; `PersonBody` gives the pose to draw. The render side
 * (src/render/people) puts it on an Actors character.
 */
export * from './acts';
export * from './rig';
export * from './database';
export * from './gaze';
export * from './player';
export * from './arm';
export * from './strike';
export * from './tools';
export * from './turn';
export * from './body';
export * from './measure';
export * from './clips';
export * from './pack';
export * from './forged';
export * from './room';
