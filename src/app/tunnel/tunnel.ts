/**
 * The way into the world (the loading tunnel): once New game or Continue is chosen, the title gives way to a swirling
 * passage through rune-cut stone while that one world is built, and the passage ends in a burst of light that opens
 * on the hero. It is drawn in its own worker (tunnel.worker.ts) on a canvas handed over to it, so the page's own work
 * (laying the world out, handing it to the graphics card) never stutters it; a browser that cannot hand a canvas over
 * draws it on the page (tunnelLoop.ts). Made at the start, hidden: its pictures load and its shaders build while the
 * title shows, so it is ready the moment it is wanted. Plain DOM and WebGL 2, no three.js (boot.ts loads it).
 */
import './tunnel.css';
import { el } from '../dom';
import { TunnelLoop, type TunnelNews, type TunnelOrder, type TunnelUrls } from './tunnelLoop';

/** The share of the way each loading step (main.ts) marks, in the order they come. */
const STEPS = ['Finding the start', 'Filling the seas', 'Dressing the hero', 'Turning out the herds', 'Growing the woods', 'Preparing shaders', 'Raising the land', 'Planting the trees'];

export class Tunnel {
  private readonly canvas: HTMLCanvasElement;
  private readonly line: HTMLDivElement;
  private readonly root: HTMLDivElement;
  private readonly send: (o: TunnelOrder) => void;
  private readonly worker: Worker | null = null;
  private onPeak: (() => void) | null = null;
  private onShown: (() => void) | null = null;
  private showing = false;
  private broken = false;
  private readonly t0 = performance.now();
  private readonly resize = () => this.send({ kind: 'size', ...this.size() });

  /** `land`: the picture of the land that waits at the far end (the title's painted still). */
  constructor(land: string, calm: boolean) {
    const base = import.meta.env.BASE_URL;
    const urls: TunnelUrls = { rune: `${base}tunnel/rune.webp`, mist: `${base}tunnel/mist.webp`, nebula: `${base}tunnel/nebula.webp`, land };
    this.canvas = el('canvas', { className: 'tn-way' });
    this.line = el('div', { className: 'tn-line' });
    this.root = el('div', { id: 'tunnel' }, this.canvas, this.line);
    document.body.append(this.root);
    const { w, h } = this.size();
    const told = (n: TunnelNews) => this.onNews(n);
    if (typeof this.canvas.transferControlToOffscreen === 'function' && typeof Worker === 'function') {
      const off = this.canvas.transferControlToOffscreen();
      this.worker = new Worker(new URL('./tunnel.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<TunnelNews>) => told(e.data);
      this.worker.onerror = (e) => told({ kind: 'failed', why: e.message });
      this.send = (o) => this.worker!.postMessage(o);
      this.worker.postMessage({ kind: 'start', canvas: off, urls, calm, w, h } satisfies TunnelOrder, [off]);
    } else {
      // On the page: it runs between the page's own tasks (and stutters with them).
      const loop = new TunnelLoop(this.canvas, urls, calm, w, h, told);
      this.send = (o) => loop.order(o);
    }
    addEventListener('resize', this.resize);
  }

  /** The tunnel shows (fading in over the title, once its first frame is drawn); `shown` is called then. */
  appear(shown: () => void): void {
    if (this.showing) return;
    this.showing = true;
    this.onShown = shown;
    this.send({ kind: 'run' });
    if (this.broken) this.fallBack();
  }

  /** A loading step began: the way's end comes nearer. The line under it names the step, faintly. */
  set(step: string): void {
    const i = STEPS.indexOf(step);
    if (i >= 0) this.send({ kind: 'progress', f: (i + 0.5) / STEPS.length });
    this.line.textContent = step;
    console.info(`[load] ${((performance.now() - this.t0) / 1000).toFixed(1)} s: ${step}`);
  }

  /** The world is built: the rush and the burst of light; `peak` is called when the light fills the view (the game shows under it), then the tunnel fades. */
  finish(peak: () => void): void {
    this.onPeak = peak;
    this.line.classList.add('gone');
    this.send({ kind: 'burst' });
    if (this.broken) this.onNews({ kind: 'peak', frames: 0, fps: 0, worst: 0 });
  }

  failWith(title: string, detail: string): void {
    this.line.textContent = `${title}: ${detail}`;
    this.line.classList.add('tn-fail');
  }

  private onNews(n: TunnelNews): void {
    if (n.kind === 'shown') {
      this.root.classList.add('shown');
      const f = this.onShown;
      this.onShown = null;
      f?.();
    } else if (n.kind === 'peak') {
      if (n.frames) console.info(`[tunnel] ${n.frames} frames, ${n.fps.toFixed(0)} a second, the longest ${n.worst.toFixed(0)} ms`);
      const f = this.onPeak;
      this.onPeak = null;
      f?.();
      this.root.classList.add('out');
      removeEventListener('resize', this.resize);
      window.setTimeout(() => this.close(), 1200);
    } else {
      console.warn(`[tunnel] not drawn: ${n.why}`);
      this.broken = true;
      if (this.showing) this.fallBack();
      if (this.onPeak) this.onNews({ kind: 'peak', frames: 0, fps: 0, worst: 0 });
    }
  }

  /** Without the way (no WebGL 2, or it failed): the dark with its line, then a plain fade. */
  private fallBack(): void {
    this.root.classList.add('shown', 'plain');
    const f = this.onShown;
    this.onShown = null;
    f?.();
  }

  private close(): void {
    this.send({ kind: 'stop' });
    this.worker?.terminate();
    this.root.remove();
  }

  /** The canvas's size in pixels (the device's, at most 2 per CSS pixel). */
  private size(): { w: number; h: number } {
    const r = Math.min(2, devicePixelRatio || 1);
    return { w: Math.max(1, Math.round(innerWidth * r)), h: Math.max(1, Math.round(innerHeight * r)) };
  }
}
