import { parseSeed } from '@futuremagic/core';
import { openLand, type LaidLand } from '../src/world/land';
import { classic } from '../src/setting/classic/index';
import { SMALL } from './small';

let laid: LaidLand | null = null;
/**
 * The 'adventron' land of the classic setting on the small rivers' grid, laid out once per test process: laying it out
 * costs about 11 s, and a dozen files stand on it (`npm test` runs the files of a process in one, so they share it).
 * Nothing a test does changes the land itself; whatever a test changes (a society, its things) is its own.
 */
export function startLand(): LaidLand {
  laid ??= openLand(parseSeed('adventron'), classic, SMALL);
  return laid;
}
