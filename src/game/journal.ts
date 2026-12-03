/**
 * The hero's journal (J): what the hero has come to know, written down as it happens so a player who was away can
 * pick up the thread. Four kinds of entry: the people met (once each), what someone told the hero when asked, what was
 * overheard of the town's news, the notices read on a board, and what the hero gave their word to. Plain data, kept in
 * the save (app/gameSave.ts), so it is tested without a browser.
 */
import { cap } from './words';

export const JOURNAL_KINDS = ['promised', 'heard', 'read', 'met'] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];

export interface JournalEntry {
  readonly kind: JournalKind;
  /** Who it came from (a person's name), if anyone. */
  readonly who?: string;
  /** For `met`: their trade or calling, if known; for `heard`/`promised`: what the hero had asked or said. */
  readonly about?: string;
  /** The words (the answer, the notice's text; for `met`, where they were met). */
  readonly text: string;
  /** The game minute it was written. */
  readonly t: number;
  /** For `heard`: the camps it told of, marked on the hero's map (world x, z, and the mark's words). */
  readonly marks?: readonly JournalMark[];
}

/** A camp told of, as the map names it: who keeps there, and whom they took if that is why it was told. */
export function campLabel(m: { readonly what: string; readonly took?: string }): string {
  return m.took ? `${cap(m.what)} (${m.took} taken)` : cap(m.what);
}

/** A place marked on the map from what was heard. */
export interface JournalMark {
  readonly x: number;
  readonly z: number;
  readonly label: string;
}

export interface JournalSave {
  readonly entries: readonly JournalEntry[];
  /** How many entries were there when the journal was last opened. */
  readonly seen: number;
}

/** Entries kept at most (the oldest of what was heard or read go first; people met and words given stay). */
export const JOURNAL_KEPT = 160;

export class Journal {
  private list: JournalEntry[] = [];
  /** Entries there when last opened: the ones after are new. */
  seen = 0;

  constructor(saved?: unknown) {
    const s = saved && typeof saved === 'object' ? (saved as Partial<JournalSave>) : null;
    if (s && Array.isArray(s.entries)) this.list = s.entries.filter(isEntry).slice(-JOURNAL_KEPT);
    this.seen = Math.min(this.list.length, typeof s?.seen === 'number' && s.seen >= 0 ? Math.floor(s.seen) : this.list.length);
  }

  get entries(): readonly JournalEntry[] { return this.list; }

  /** Entries written since the journal was last opened. */
  get unseen(): number { return this.list.length - this.seen; }

  /**
   * Writes `e` in, unless it is already there (a person met before; the same words from the same person, or the same
   * notice). True if it was written.
   */
  write(e: JournalEntry): boolean {
    if (!e.text.trim()) return false;
    const same = (o: JournalEntry) => o.kind === e.kind && o.who === e.who && (e.kind === 'met' || o.text === e.text);
    if (this.list.some(same)) return false;
    this.list.push({ ...e });
    if (this.list.length > JOURNAL_KEPT) {
      const drop = this.list.findIndex((o) => o.kind === 'heard' || o.kind === 'read');
      this.list.splice(drop >= 0 ? drop : 0, 1);
      this.seen = Math.max(0, this.seen - 1);
    }
    return true;
  }

  /** The entries of one kind, newest first. */
  of(kind: JournalKind): JournalEntry[] {
    return this.list.filter((e) => e.kind === kind).reverse();
  }

  /** The places marked from what was heard, one per place (the latest words for it). */
  get places(): JournalMark[] {
    const at = new Map<string, JournalMark>();
    for (const e of this.list) for (const m of e.marks ?? []) at.set(`${Math.round(m.x)},${Math.round(m.z)}`, m);
    return [...at.values()];
  }

  /** The journal was opened: everything in it has been seen. */
  read(): void { this.seen = this.list.length; }

  asSaved(): JournalSave {
    return { entries: this.list.map((e) => ({ ...e, ...(e.marks ? { marks: e.marks.map((m) => ({ ...m })) } : {}) })), seen: this.seen };
  }
}

function isEntry(e: unknown): e is JournalEntry {
  if (!e || typeof e !== 'object') return false;
  const o = e as Record<string, unknown>;
  return (JOURNAL_KINDS as readonly unknown[]).includes(o.kind) && typeof o.text === 'string' && typeof o.t === 'number'
    && (o.who === undefined || typeof o.who === 'string') && (o.about === undefined || typeof o.about === 'string')
    && (o.marks === undefined || (Array.isArray(o.marks) && o.marks.every((m) => m && typeof m.x === 'number' && typeof m.z === 'number' && typeof m.label === 'string')));
}

const PARTS: readonly [number, string][] = [[5, 'night'], [12, 'morning'], [14, 'midday'], [18, 'afternoon'], [22, 'evening'], [24, 'night']];

/** When an entry was written, as the hero would put it: "Day 1, morning". */
export function journalWhen(t: number): string {
  const day = Math.floor(t / 1440) + 1, h = ((t % 1440) + 1440) % 1440 / 60;
  return `Day ${day}, ${PARTS.find(([to]) => h < to)![1]}`;
}
