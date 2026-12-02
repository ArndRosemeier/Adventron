/**
 * Where the map writes its names (app/mapUi.ts): each beside its mark, right of it if there is room, else left, above
 * or below, and never over another name or another mark. A name with no room anywhere is left out (its mark stays):
 * the ones asked first win, so the caller asks the names that matter first. Plain numbers, tested without a browser.
 */

/** A name to write by a mark at (x, y) of radius `r` on the sheet, `w` × `h` pixels of text. */
export interface LabelAsk {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly w: number;
  readonly h: number;
}

/** A name written: its text's left end and baseline. */
export interface LabelPut {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  /** Which ask it answers (its index). */
  readonly ask: number;
}

type Box = readonly [number, number, number, number];
const boxesMeet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** The gap between a mark and its name (px). */
const GAP = 4;

/**
 * The names that fit, in the order asked. `marks`: every mark on the sheet (x, y, r), none of which a name may cover;
 * `size`: the sheet's side (names stay on it).
 */
export function placeLabels(asks: readonly LabelAsk[], marks: readonly (readonly [number, number, number])[], size: number): LabelPut[] {
  const taken: Box[] = marks.map(([x, y, r]) => [x - r, y - r, x + r, y + r]);
  const out: LabelPut[] = [];
  asks.forEach((a, i) => {
    const d = a.r + GAP, mid = a.y + a.h * 0.35;
    // Right, left, above, below: the text's left end and baseline.
    const spots: [number, number][] = [[a.x + d, mid], [a.x - d - a.w, mid], [a.x - a.w / 2, a.y - d - a.h * 0.25], [a.x - a.w / 2, a.y + d + a.h * 0.75]];
    for (const [x, y] of spots) {
      const box: Box = [x - 1, y - a.h * 0.8, x + a.w + 1, y + a.h * 0.25];
      if (box[0] < 0 || box[1] < 0 || box[2] > size || box[3] > size) continue;
      // (Its own mark is not in its way: the spots stand clear of it.)
      if (taken.some((o) => boxesMeet(box, o))) continue;
      taken.push(box);
      out.push({ text: a.text, x, y, ask: i });
      return;
    }
  });
  return out;
}
