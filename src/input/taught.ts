/**
 * The keys a newcomer is taught (app/keyStrip.ts shows them): which, by what they do, and when one counts as used.
 * Plain data over the bindings, so it is tested without a browser.
 */
import { keyLabel, type Action, type Bindings } from './controls';

/** A key to teach: the actions whose keys it shows (or a fixed key), and what it does. */
interface Hint {
  readonly id: string;
  readonly actions?: readonly Action[];
  /** A key or mouse word shown as it is (`Enter`, `Drag`), and the `KeyboardEvent.code`s that use it. */
  readonly fixed?: { readonly label: string; readonly codes: readonly string[] };
  readonly label: string;
}

export const HINTS: readonly Hint[] = [
  { id: 'move', actions: ['forward', 'turnLeft', 'back', 'turnRight'], label: 'walk' },
  { id: 'look', fixed: { label: 'Drag', codes: [] }, label: 'look about' },
  { id: 'talk', actions: ['talk'], label: 'talk' },
  { id: 'search', actions: ['search'], label: 'search' },
  { id: 'map', actions: ['map'], label: 'map' },
  { id: 'journal', actions: ['journal'], label: 'journal' },
  { id: 'pack', actions: ['pack'], label: 'pack' },
  { id: 'say', fixed: { label: 'Enter', codes: ['Enter', 'NumpadEnter'] }, label: 'speak' },
  { id: 'menu', fixed: { label: 'Esc', codes: ['Escape'] }, label: 'all keys' },
];

/** The hints still to teach (`learned`: ids used), each with the labels of its keys as bound now. */
export function hintsLeft(bindings: Bindings, learned: ReadonlySet<string>, layout?: ReadonlyMap<string, string>): { id: string; keys: string[]; label: string }[] {
  return HINTS.filter((h) => !learned.has(h.id)).map((h) => ({
    id: h.id,
    keys: h.fixed ? [h.fixed.label] : (h.actions ?? []).map((a) => keyLabel(bindings[a][0] || bindings[a][1], layout)).filter((k) => k !== ''),
    label: h.label,
  })).filter((h) => h.keys.length > 0);
}

/** The hint a key press uses (by `KeyboardEvent.code`), if any. */
export function hintOf(bindings: Bindings, code: string): string | null {
  for (const h of HINTS) {
    if (h.fixed ? h.fixed.codes.includes(code) : (h.actions ?? []).some((a) => bindings[a].includes(code))) return h.id;
  }
  return null;
}

