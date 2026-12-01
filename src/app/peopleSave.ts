/**
 * What the land's people know and feel, saved (review P2: the town forgot everything on every reload): each
 * settlement's society as it stood (people/society.ts SocietySnapshot: minds, days, things, troubles, hires), each
 * packed on its own (@futuremagic/core pack: names and shapes written once), then all deflated together, kept in this browser's IndexedDB beside the
 * small game save (app/gameSave.ts), which it belongs to by the game's id. A town of 190 is about 1.2 MB so.
 *
 * Each snapshot keeps its own time: restored, a society goes on from there to the clock (the follow test: the same day
 * however it was stepped), so a snapshot written a little before the game save still fits it.
 */
import { pack, unpack } from '@futuremagic/core';
import type { SocietySnapshot } from '../people/society';
import { keepBytes, keptBytes } from '../persist/kept';

/** Bump when a save from before can no longer be read; such people are then made anew (the game save still loads). */
export const PEOPLE_VERSION = 1;

export interface PeopleSave {
  readonly v: number;
  /** The game these people belong to (GameSave.game). */
  readonly game: string;
  /** Each settlement's people, by its id: its SocietySnapshot packed on its own (so one not changed since is not packed again). */
  readonly towns: Readonly<Record<string, Uint8Array>>;
}

const keyOf = (slot: string) => `people:${slot}`;

async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** The towns' packed people as one squeezed piece. */
export function packPeople(game: string, towns: Readonly<Record<string, Uint8Array>>): Promise<Uint8Array> {
  return through(pack({ v: PEOPLE_VERSION, game, towns } satisfies PeopleSave), new CompressionStream('deflate-raw'));
}

/** Each town's people in `bytes`, if they are this game's and this version can read them. */
export async function unpackPeople(bytes: Uint8Array, game: string): Promise<Record<string, SocietySnapshot> | null> {
  try {
    const s = unpack(await through(bytes, new DecompressionStream('deflate-raw'))) as Partial<PeopleSave> | null;
    if (!s || s.v !== PEOPLE_VERSION || s.game !== game || !s.towns || typeof s.towns !== 'object') return null;
    const out: Record<string, SocietySnapshot> = {};
    for (const id in s.towns) {
      const b = s.towns[id];
      if (b instanceof Uint8Array) out[id] = unpack(b) as SocietySnapshot;
    }
    return out;
  } catch {
    return null;
  }
}

/** A settlement's people as the save sees them (app/residents.ts): when their day stands, and it as plain data. */
export interface KeptTown {
  readonly now: number | null;
  snapshot(): SocietySnapshot | null;
}

/**
 * Writes the land's people to a slot now and then. Packing a big town takes a few hundred milliseconds, so a town
 * whose day has not moved since the last write (the hero far off) is not packed again.
 */
export class PeopleKeeper {
  private readonly packs = new Map<string, { now: number; bytes: Uint8Array }>();
  private writing = false;

  constructor(private readonly slot: string, private readonly game: string) {}

  /** Writes every town's people; false when not kept (or a write is still going). */
  async keepTowns(towns: Iterable<readonly [string, KeptTown]>): Promise<boolean> {
    if (this.writing) return false;
    this.writing = true;
    try {
      const out: Record<string, Uint8Array> = {};
      for (const [id, town] of towns) {
        const now = town.now;
        if (now === null) continue;
        let p = this.packs.get(id);
        if (!p || p.now !== now) {
          const snap = town.snapshot();
          if (!snap) continue;
          // (At once: the snapshot shares the living minds.)
          this.packs.set(id, p = { now, bytes: pack(snap) });
        }
        out[id] = p.bytes;
      }
      return await keepBytes(keyOf(this.slot), await packPeople(this.game, out));
    } finally {
      this.writing = false;
    }
  }
}

/** The people saved in the slot for game `game`, by settlement, if any. */
export async function readPeople(slot: string, game: string): Promise<Record<string, SocietySnapshot> | null> {
  const bytes = await keptBytes(keyOf(slot));
  return bytes ? unpackPeople(bytes, game) : null;
}
