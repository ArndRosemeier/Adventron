/**
 * The saved game (step 1f): the world's seed (the land and everything on it come from it again, A2), where the hero
 * stood and faced, the hero's sheet (game/character.ts), and the camps' dead and what was searched at them (app/camps.ts).
 * Kept in this browser, written now and then while playing and when the page is left. Continue on the title loads it:
 * the page restarts with the save's slot pending (persist/local.ts PENDING_LOAD) and the game starts from it.
 */
import { PENDING_LOAD, loadLocal, saveLocal } from '../persist/local';
import type { CharacterSave } from '../game/character';
import type { CampsKept } from './camps';
import type { PortalStoneSave } from '../game/portalStone';

/** The one slot for now. */
export const SAVE_SLOT = 'save';
/** Bump when a save from before can no longer be read; such a save is left unread. */
const VERSION = 1;

export interface GameSave {
  readonly v: number;
  /** The world's seed as given (`?seed=`), and the setting's id. */
  readonly seed: string;
  readonly setting: string;
  /** Where the hero stood (x, z) and faced (yaw, rad). */
  readonly at: readonly [number, number, number];
  readonly hero: CharacterSave;
  readonly camps: CampsKept;
  /** The portal stone's home and far glyphs (game/portalStone.ts); none in a save from before it worked. */
  readonly stone?: PortalStoneSave;
  /** When it was written (ms since 1970), for the title's line. */
  readonly when: number;
}

/** The save in the slot, if there is one this game can read. */
export function savedGame(slot = SAVE_SLOT): GameSave | null {
  const s = loadLocal(slot) as Partial<GameSave> | null;
  return s && s.v === VERSION && typeof s.seed === 'string' && Array.isArray(s.at) && s.hero && s.camps ? (s as GameSave) : null;
}

/** The save this start was asked to load (Continue restarted the page for it), taken off the pending line; null for a new game. */
export function pendingSave(): GameSave | null {
  const slot = loadLocal(PENDING_LOAD);
  if (typeof slot !== 'string') return null;
  saveLocal(PENDING_LOAD, null);
  return savedGame(slot);
}

/** Writes the game to the slot. */
export function writeSave(save: Omit<GameSave, 'v' | 'when'>, slot = SAVE_SLOT): void {
  saveLocal(slot, { v: VERSION, when: Date.now(), ...save } satisfies GameSave);
}

/** Restarts the page to load the slot. */
export function loadOnRestart(slot = SAVE_SLOT): void {
  saveLocal(PENDING_LOAD, slot);
  location.reload();
}

/** The title's line for a save: when it was written. */
export function saveLabel(s: GameSave): string {
  return new Date(s.when).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}
