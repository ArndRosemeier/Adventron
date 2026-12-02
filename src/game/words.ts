/** Small helpers for the game's own lines (HUD, notes, cards): no talk, no people. Pure. */

/** The line with its first letter made a capital. */
export const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A line's `{key}` slots filled from `values` (a slot with no value is left as it is). */
export const fill = (text: string, values: Readonly<Record<string, string>>): string =>
  text.replace(/\{(\w+)\}/g, (slot, key: string) => values[key] ?? slot);

/** Things named in a run: "a", "a and b", "a, b and c". */
export const listOf = (items: readonly string[]): string =>
  items.length <= 1 ? items[0] ?? '' : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
