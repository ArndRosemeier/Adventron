/**
 * The player's map (plan: src/app holds the map and minimap): a parchment of the land, drawn from the height field
 * (hill shade and contours, the woods washed green, the water blue-grey) with the roads, the towns' streets and
 * houses, the places that matter in them (the smithy, the inn, the temple, the hall) and where the hero stands and
 * faces. The land is laid out once from the seed (A2), so the map draws all of it: the hero can find their way from
 * the first minute. The map key (M) unrolls it; the wheel zooms, dragging pans. It always opens on the hero.
 * The same sheet, small and without names, is the minimap's land (paintAround).
 */
import type { TownPlan } from '@futuremagic/settlement';
import { el } from './dom';
import { KeyWindow, type WindowHost } from './window';
import { placeLabels, type LabelAsk } from './mapLabels';

export interface MapHost extends WindowHost {
  /** Ground height and water depth (> 0: water) at a point. */
  height(x: number, z: number): number;
  water(x: number, z: number): number;
  /** How wooded the land is, 0 (open) .. 1 (closed wood): the woods are inked green. */
  woods?(x: number, z: number): number;
  /** Where the hero is and faces (yaw as the walker's: 0 north). */
  heroAt(): { readonly x: number; readonly z: number; readonly yaw: number };
  /** The places drawn on the sheet with their names. */
  signs(): readonly MapSign[];
  /** The roads on the land (points as x, y, z triples). */
  roadLines(): readonly MapRoad[];
  /** The bridges where the ways cross the water. */
  bridges?(): readonly MapBridge[];
}

/** A bridge drawn on the map: its deck's ends and half its width (m). */
export interface MapBridge {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly half: number;
}

/** A road drawn on the map. */
export interface MapRoad {
  readonly pts: readonly number[];
  readonly way: string;
}

/**
 * A place on the map: `home` is where people one can meet live and work (drawn in red ink, its name in italics, and
 * a stud on the minimap's rim when it lies beyond it); `place` a house everyone knows (a small shield of brown ink);
 * `heard` where foes keep, as the hero was told (two crossed strokes of red ink).
 */
export interface MapSign {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly label: string;
  readonly kind: 'home' | 'place' | 'heard';
  /** Which names are written first where they crowd (0 first; none: after all ranked). */
  readonly rank?: number;
}

/** Metres across the parchment at zoom 1, and its pixels per side. */
const SPAN = 640;
const SIZE = 640;
/**
 * The land is painted in two layers of tiles: coarse ones of COARSE_TILE metres, COARSE samples per side (16 m a
 * sample), always under everything, and close up fine ones of TILE metres, FINE samples per side (3.2 m a sample),
 * from where a fine tile is FINE_PIXELS on the sheet. Only the last FINE_KEPT fine tiles are kept: every tile is a
 * canvas, and thousands of them (the whole land in fine tiles) ran the graphics card out of memory.
 */
const TILE = 128;
const FINE = 40;
const COARSE_TILE = 1024;
const COARSE = 64;
const FINE_PIXELS = 48;
const FINE_KEPT = 400;
/** Milliseconds of tile painting per drawing of the map; the rest follows in later frames. */
const INK_BUDGET = 6;
/** Zoom limits: about 10 km across the sheet at the widest, 80 m at the closest. */
const ZOOM_MIN = 0.064;
const ZOOM_MAX = 8;
/** Names of the houses everyone knows are written from this zoom on (the homes' always). */
const NAMES_FROM = 0.7;
const INK = '#3a2c1c';

export class MapUi extends KeyWindow {
  private readonly canvas: HTMLCanvasElement;
  /** Painted land, by tile key: the fine tiles (the most recently drawn last) and the coarse ones. */
  private readonly tiles = new Map<number, HTMLCanvasElement>();
  private readonly coarse = new Map<number, HTMLCanvasElement>();
  private inking = 0;
  private zoom = 1.4;
  private cx = 0;
  private cz = 0;

  /** `plans`: every town on the land, each drawn alike. */
  constructor(private readonly plans: () => readonly TownPlan[], private readonly map: MapHost) {
    const canvas = el('canvas', { width: SIZE, height: SIZE, className: 'parchment' });
    super('Map', 'map', 'map', map, el('div', { className: 'body' }, canvas, el('p', { className: 'hint', textContent: 'Wheel: zoom. Drag: move.' })));
    this.canvas = canvas;
    this.canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); this.drawSheet(); }, { passive: false });
    let drag: [number, number] | null = null;
    this.canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; this.canvas.setPointerCapture(e.pointerId); });
    this.canvas.addEventListener('pointerup', () => { drag = null; });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const k = SPAN / SIZE / this.zoom * (SIZE / this.canvas.clientWidth);
      this.cx -= (e.clientX - drag[0]) * k; this.cz -= (e.clientY - drag[1]) * k;
      drag = [e.clientX, e.clientY];
      this.drawSheet();
    });
  }

  protected closed(): void { cancelAnimationFrame(this.inking); this.inking = 0; }

  /** The camps told of that the map has opened on already (by place). */
  private readonly marksSeen = new Set<string>();

  protected opened(): void {
    this.lookAtNews();
    this.drawSheet();
  }

  /** The map always opens on the hero, and wide enough to show any camp told of since it was last open. */
  private lookAtNews(): void {
    const hero = this.map.heroAt();
    [this.cx, this.cz] = [hero.x, hero.z];
    const fresh = this.map.signs().filter((sg) => sg.kind === 'heard' && !this.marksSeen.has(`${Math.round(sg.x)},${Math.round(sg.z)}`));
    for (const sg of fresh) this.marksSeen.add(`${Math.round(sg.x)},${Math.round(sg.z)}`);
    if (!fresh.length) return;
    // Half way between the hero and the farthest of them, and wide enough for it with a margin for the names.
    const far = fresh.reduce((a, m) => (Math.hypot(m.x - hero.x, m.z - hero.z) > Math.hypot(a.x - hero.x, a.z - hero.z) ? m : a));
    [this.cx, this.cz] = [(hero.x + far.x) / 2, (hero.z + far.z) / 2];
    this.zoom = Math.min(this.zoom, Math.max(ZOOM_MIN, SPAN / (Math.hypot(far.x - hero.x, far.z - hero.z) * 1.35 + 120)));
  }

  private drawSheet(): void {
    this.paintMap(this.canvas, this.cx, this.cz, this.zoom);
  }

  /**
   * The minimap's sheet: the same land, roads, towns and places round (x, z), `across` metres across the canvas,
   * north up; no names, no hero and no north (the minimap's own rim and arrow show those). False while some of the
   * land is still to be inked.
   */
  paintAround(canvas: HTMLCanvasElement, x: number, z: number, across: number): boolean {
    return this.paintMap(canvas, x, z, SPAN / across, true);
  }

  /** Land tiles being inked a few rows at a time (by layer and tile key): a tile is never painted in one go. */
  private readonly tileInk = new Map<string, TileInk>();

  /**
   * One tile of land: hill shade, water and contours (the land does not change, so once). It carries one sample more
   * on every side, so the smoothed picture has no light seam where tiles meet. Inked a few rows at a time until
   * `until` (ms, performance.now; at least one row each call): the tile once whole, else null (to be gone on with).
   */
  private paintTile(ti: number, tj: number, tile: number, raster: number, until: number): HTMLCanvasElement | null {
    const id = `${tile}:${ti},${tj}`;
    let t = this.tileInk.get(id);
    if (!t) {
      const R = raster + 2, step = tile / raster, c = el('canvas', { width: R, height: R });
      t = { R, step, x0: ti * tile - step, z0: tj * tile - step, c, img: c.getContext('2d')!.createImageData(R, R), h: new Float32Array((R + 1) * (R + 1)), hRow: 0, row: 0 };
      this.tileInk.set(id, t);
    }
    const { R, step, x0, z0, h, img } = t;
    let first = true;
    // The heights first (a row more than the pixels: each pixel's slope reads the next row), then the pixels.
    while (t.hRow <= R && (first || performance.now() < until)) {
      const j = t.hRow++;
      for (let i = 0; i <= R; i++) h[j * (R + 1) + i] = this.map.height(x0 + i * step, z0 + j * step);
      first = false;
    }
    while (t.hRow > R && t.row < R && (first || performance.now() < until)) {
      const j = t.row++;
      first = false;
      for (let i = 0; i < R; i++) {
        const k = j * (R + 1) + i, y = h[k];
        const dx = h[k + 1] - y, dz = h[k + R + 1] - y;
        // Light from the north-west; contours every 10 m.
        const shade = Math.max(-0.35, Math.min(0.35, (-dx - dz) / step * 0.6));
        const contour = Math.floor(y / 10) !== Math.floor(h[k + 1] / 10) || Math.floor(y / 10) !== Math.floor(h[k + R + 1] / 10);
        const px = x0 + (i + 0.5) * step, pz = z0 + (j + 0.5) * step;
        const wet = this.map.water(px, pz) > 0.05;
        // Parchment, a touch greener low and browner high; the woods washed green over it; water blue-grey.
        const up = Math.max(0, Math.min(1, y / 400));
        let r = 222 + 10 * up, gr = 210 - 6 * up, b = 166 - 4 * up;
        const wood = wet ? 0 : (this.map.woods?.(px, pz) ?? 0);
        if (wood > 0) { const f = 0.6 * Math.min(1, wood * 1.3); r += (128 - r) * f; gr += (152 - gr) * f; b += (100 - b) * f; }
        if (wet) { r = 128; gr = 160; b = 168; }
        const f = 1 + shade;
        const p = (j * R + i) * 4;
        img.data[p] = r * f - (contour ? 40 : 0);
        img.data[p + 1] = gr * f - (contour ? 45 : 0);
        img.data[p + 2] = b * f - (contour ? 50 : 0);
        img.data[p + 3] = 255;
      }
    }
    if (t.row < R) return null;
    this.tileInk.delete(id);
    t.c.getContext('2d')!.putImageData(img, 0, 0);
    return t.c;
  }

  private paintMap(canvas: HTMLCanvasElement, cx: number, cz: number, zoom: number, small = false): boolean {
    const g = canvas.getContext('2d')!;
    const size = canvas.width;
    const s = (size / SPAN) * zoom, u = size / SIZE;
    const X = (x: number) => size / 2 + (x - cx) * s, Z = (z: number) => size / 2 + (z - cz) * s;
    g.fillStyle = '#d8c49a';
    g.fillRect(0, 0, size, size);
    const half = size / 2 / s;
    const t0 = performance.now();
    let missing = false;
    g.imageSmoothingEnabled = true;
    /** Each tile of a layer on the sheet: painted when there is time left (one at least each drawing), else left out. */
    const inkLayer = (tile: number, raster: number, cache: Map<number, HTMLCanvasElement>, keep: number) => {
      const ti0 = Math.floor((cx - half) / tile), ti1 = Math.floor((cx + half) / tile);
      const tj0 = Math.floor((cz - half) / tile), tj1 = Math.floor((cz + half) / tile);
      let painted = 0;
      for (let tj = tj0; tj <= tj1; tj++) for (let ti = ti0; ti <= ti1; ti++) {
        const key = (ti + 32768) * 65536 + (tj + 32768);
        let c = cache.get(key);
        if (c) { cache.delete(key); cache.set(key, c); }
        else {
          // (A few rows of one tile at least each drawing, more while there is time; the rest are drawn later.)
          const ink = !painted++ || performance.now() - t0 <= INK_BUDGET ? this.paintTile(ti, tj, tile, raster, t0 + INK_BUDGET) : null;
          if (!ink) { missing = true; continue; }
          cache.set(key, (c = ink));
        }
        const r = c.width - 2;
        g.drawImage(c, 1, 1, r, r, X(ti * tile), Z(tj * tile), tile * s, tile * s);
      }
      for (const key of cache.keys()) { if (cache.size <= keep) break; cache.delete(key); }
    };
    // The coarse land under everything (it stands in while the fine tiles are painted), the fine close up.
    inkLayer(COARSE_TILE, COARSE, this.coarse, Infinity);
    if (TILE * s >= FINE_PIXELS) inkLayer(TILE, FINE, this.tiles, FINE_KEPT);
    if (missing && !small && this.isOpen && !this.inking) this.inking = requestAnimationFrame(() => { this.inking = 0; if (this.isOpen) this.drawSheet(); });
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const r of this.map.roadLines()) {
      // (Only the roads that cross the sheet: the land's every road, every time, cost the minimap tens of ms.)
      const [rx0, rz0, rx1, rz1] = roadBox(r);
      if (rx1 < cx - half || rx0 > cx + half || rz1 < cz - half || rz0 > cz + half) continue;
      g.strokeStyle = '#8a7350';
      g.lineWidth = Math.max(1, (r.way === 'road' ? 5.5 : 3.6) * s * 0.8);
      g.beginPath();
      for (let i = 0; i < r.pts.length; i += 3) (i ? g.lineTo : g.moveTo).call(g, X(r.pts[i]), Z(r.pts[i + 2]));
      g.stroke();
    }
    for (const plan of this.plans()) {
      // Far off the sheet: nothing of it to draw.
      if (Math.abs(plan.centre[0] - cx) - plan.radius * 2 > half || Math.abs(plan.centre[1] - cz) - plan.radius * 2 > half) continue;
      for (const st of plan.streets) {
        g.strokeStyle = st.kind === 'track' ? '#8a7350' : '#6a5438';
        g.lineWidth = Math.max(1, st.width * s * 0.8);
        g.beginPath();
        for (let i = 0; i < st.pts.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, X(st.pts[i]), Z(st.pts[i + 1]));
        if (st.closed) g.closePath();
        g.stroke();
      }
      poly(g, plan.market, X, Z);
      g.fillStyle = '#c9b48a'; g.fill();
      for (const b of plan.buildings) {
        poly(g, b.poly, X, Z);
        g.fillStyle = b.kind === 'house' || b.kind === 'cottage' || b.kind === 'farmhouse' || b.kind === 'barn' ? INK : '#5a3a24';
        g.fill();
      }
    }
    for (const b of this.map.bridges?.() ?? []) paintBridge(g, b, X, Z, s, u, cx, cz, half);
    const k = 6 * Math.max(1, u) * (small ? 1.6 : 1);
    // The marks first (a home's red dot, a known house's brown shield), then their names where they fit (mapLabels.ts):
    // the homes' before the houses', each nearest the middle of the sheet first, none over another name or a mark.
    const shown = this.map.signs().map((sg) => ({ sg, x: X(sg.x), z: Z(sg.z) })).filter(({ x, z }) => x >= -60 && z >= -60 && x <= size + 60 && z <= size + 60);
    // Far out, a town's dots would run into one smear: smaller.
    const dot = 0.8 * k * Math.min(1, Math.max(0.45, zoom / NAMES_FROM));
    const marks: [number, number, number][] = [];
    for (const { sg, x, z } of shown) {
      if (sg.kind === 'home') {
        // A small dot of red ink: where people one can meet live and work.
        g.fillStyle = '#a0281e';
        g.beginPath(); g.arc(x, z, dot, 0, Math.PI * 2); g.fill();
        marks.push([x, z, dot]);
        continue;
      }
      if (sg.kind === 'heard') {
        // Two crossed strokes of red ink: foes keep here, as the hero was told.
        const c = k * 1.1;
        g.strokeStyle = '#8c1c12'; g.lineWidth = Math.max(2, k * 0.45); g.lineCap = 'round';
        g.beginPath(); g.moveTo(x - c, z - c); g.lineTo(x + c, z + c); g.moveTo(x + c, z - c); g.lineTo(x - c, z + c); g.stroke();
        marks.push([x, z, c]);
        continue;
      }
      // A small shield of brown ink.
      g.fillStyle = '#5a3a24';
      g.beginPath(); g.moveTo(x - k, z - k); g.lineTo(x + k, z - k); g.lineTo(x + k, z); g.quadraticCurveTo(x + k, z + k, x, z + k * 1.5); g.quadraticCurveTo(x - k, z + k, x - k, z); g.closePath(); g.fill();
      marks.push([x, z, k]);
    }
    if (!small) {
      const homeFont = `italic 600 ${Math.round(15 * Math.max(1, u))}px Georgia, serif`, placeFont = `${Math.round(13 * Math.max(1, u))}px Georgia, serif`;
      // The houses a newcomer looks for first (the inn, the smithy ...), then homes before houses, then nearest the middle.
      const order = (a: (typeof shown)[number], b: (typeof shown)[number]) => (a.sg.rank ?? 9) - (b.sg.rank ?? 9)
        || (a.sg.kind === 'home' ? 0 : 1) - (b.sg.kind === 'home' ? 0 : 1)
        || Math.hypot(a.x - size / 2, a.z - size / 2) - Math.hypot(b.x - size / 2, b.z - size / 2);
      const named = shown.filter((s) => s.sg.kind !== 'place' || zoom >= NAMES_FROM || (s.sg.rank ?? 9) === 0).sort(order);
      const asks: LabelAsk[] = named.map(({ sg, x, z }) => {
        const home = sg.kind === 'home';
        g.font = home ? homeFont : placeFont;
        return { text: sg.label, x, y: z, r: home ? dot : k, w: g.measureText(sg.label).width, h: (home ? 15 : 13) * Math.max(1, u) };
      });
      g.textAlign = 'left';
      for (const p of placeLabels(asks, marks, size)) {
        const kind = named[p.ask].sg.kind, home = kind === 'home';
        g.font = home ? homeFont : placeFont;
        g.fillStyle = home ? '#7a1e16' : kind === 'heard' ? '#8c1c12' : INK;
        // A pale halo under the ink, so a name stays readable over roads and roofs.
        g.lineWidth = 3 * Math.max(1, u); g.strokeStyle = '#e6d6b0cc';
        g.strokeText(p.text, p.x, p.y);
        g.fillText(p.text, p.x, p.y);
      }
    }
    if (small) return !missing;
    this.paintHero(g, X, Z);
    // North.
    g.fillStyle = INK; g.font = `600 ${Math.round(16 * u)}px Georgia, serif`; g.textAlign = 'center';
    g.fillText('N', size - 28 * u, 30 * u);
    g.beginPath(); g.moveTo(size - 28 * u, 36 * u); g.lineTo(size - 33 * u, 56 * u); g.lineTo(size - 23 * u, 56 * u); g.closePath(); g.fill();
    return !missing;
  }

  /** The hero: a blue arrow where they stand, pointing the way they face. */
  private paintHero(g: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number): void {
    const hero = this.map.heroAt();
    const hx = X(hero.x), hz = Z(hero.z), fx = -Math.sin(hero.yaw), fz = -Math.cos(hero.yaw);
    g.fillStyle = '#1e4a8a';
    g.beginPath();
    g.moveTo(hx + fx * 12, hz + fz * 12);
    g.lineTo(hx - fx * 7 + fz * 7, hz - fz * 7 - fx * 7);
    g.lineTo(hx - fx * 7 - fz * 7, hz - fz * 7 + fx * 7);
    g.closePath(); g.fill();
  }
}

function poly(g: CanvasRenderingContext2D, p: readonly number[], X: (x: number) => number, Z: (z: number) => number): void {
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, X(p[i]), Z(p[i + 1]));
  g.closePath();
}

/** A land tile being inked (MapUi.paintTile): its heights filled to `hRow`, its pixels to `row`. */
interface TileInk {
  readonly R: number; readonly step: number; readonly x0: number; readonly z0: number;
  readonly c: HTMLCanvasElement; readonly img: ImageData; readonly h: Float32Array;
  hRow: number; row: number;
}

const ROAD_BOXES = new WeakMap<MapRoad, readonly [number, number, number, number]>();

/** A road's bounds on the land (x0, z0, x1, z1; made once). */
function roadBox(r: MapRoad): readonly [number, number, number, number] {
  let b = ROAD_BOXES.get(r);
  if (!b) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < r.pts.length; i += 3) { x0 = Math.min(x0, r.pts[i]); x1 = Math.max(x1, r.pts[i]); z0 = Math.min(z0, r.pts[i + 2]); z1 = Math.max(z1, r.pts[i + 2]); }
    ROAD_BOXES.set(r, b = [x0, z0, x1, z1]);
  }
  return b;
}

/**
 * A bridge as maps draw one: the way's ink carried over the water between two dark lines, their ends turned out
 * (the parapets). Left out off the sheet (`half` m round (cx, cz)).
 */
function paintBridge(g: CanvasRenderingContext2D, b: MapBridge, X: (x: number) => number, Z: (z: number) => number, s: number, u: number, cx: number, cz: number, half: number): void {
  if (Math.max(Math.abs(b.x0 - cx), Math.abs(b.x1 - cx)) > half + 20 || Math.max(Math.abs(b.z0 - cz), Math.abs(b.z1 - cz)) > half + 20) return;
  const L = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) || 1, ax = (b.x1 - b.x0) / L, az = (b.z1 - b.z0) / L;
  // Across, at least a little apart on a small sheet; the ends turned out by as much.
  const w = Math.max(b.half * s, 2.2 * u), nx = -az * w, nz = ax * w, flare = w * 0.8;
  const x0 = X(b.x0), z0 = Z(b.z0), x1 = X(b.x1), z1 = Z(b.z1);
  g.fillStyle = '#c9b48a';
  g.beginPath(); g.moveTo(x0 + nx, z0 + nz); g.lineTo(x1 + nx, z1 + nz); g.lineTo(x1 - nx, z1 - nz); g.lineTo(x0 - nx, z0 - nz); g.closePath(); g.fill();
  g.strokeStyle = INK; g.lineWidth = Math.max(1, 1.2 * u);
  for (const side of [1, -1]) {
    const ox = nx * side, oz = nz * side, fx = (ox / w) * flare, fz = (oz / w) * flare;
    g.beginPath();
    g.moveTo(x0 + ox + fx - ax * flare, z0 + oz + fz - az * flare);
    g.lineTo(x0 + ox, z0 + oz); g.lineTo(x1 + ox, z1 + oz);
    g.lineTo(x1 + ox + fx + ax * flare, z1 + oz + fz + az * flare);
    g.stroke();
  }
}
