/// <reference lib="webworker" />
/**
 * The people's motion database (src/people/body/pack.ts), built off the main thread from the human pack: about
 * half a second of decoding clips and computing features, once a game. The database's arrays go back transferred.
 */
import { installPackFetch } from './packFetch';
import { serve } from './serve';
import { peopleMotion } from '../people/body/pack';
import type { BodyDatabase, FittedLike } from '../people/body';

installPackFetch(self);

export interface MotionJob {
  readonly kind: 'motion';
  /** The pack's folder URL (ending in a slash). */
  readonly pack: string;
}
export type MotionResult = BodyDatabase & { fitted: FittedLike };

serve<MotionJob, MotionResult>(async (job) => {
  const bytes = async (path: string) => {
    const r = await fetch(new URL(path, job.pack));
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.arrayBuffer();
  };
  const result = await peopleMotion(bytes), db = result.db;
  const transfer = [...new Set([db.rotations, db.roots, db.angular, db.rootVelocity, db.travel, db.turn, db.contacts, db.features, db.clipOf, db.next, db.tagBits]
    .map((a) => a.buffer as ArrayBuffer))];
  return { result, transfer };
});
