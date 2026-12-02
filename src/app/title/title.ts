/**
 * The title as a whole (plan D46, O18): the page (TitleScreen) over its painted still, the music, and the way into
 * the game. Nothing of the world is built while it shows: the world is built once, for the game chosen (New game or
 * Continue), while the loading tunnel (../tunnel) carries the player through to it, and the tunnel's burst of light
 * opens on the hero. It is also the loading screen (`set`, `done`, `fail`), so main.ts speaks to it as to the plain one.
 */
import { loadLocal, saveLocal } from '../../persist/local';
import type { Sound } from '../sound';
import { Tunnel } from '../tunnel/tunnel';
import { dayOf, drawTitle, titleSeed, type TitleDraw } from './draw';
import type { People } from './lines';
import { TitleScreen } from './TitleScreen';

export interface TitleMenus {
  openSettings(): void;
  whatsNew(): void;
  /** Sound on or off (the setting; the levels are kept). */
  toggleSound(): void;
}

/** What was chosen on the title: a new game (with a people picked on the card, if any), or the saved one. */
export type TitleChoice = { readonly kind: 'new'; readonly people: People['id'] | null } | { readonly kind: 'continue' };

const COUNTER = 'titleCount';

export class Title {
  readonly draw: TitleDraw;
  readonly screen: TitleScreen;
  private readonly tunnel: Tunnel;
  private chosen: TitleChoice | null = null;
  private readonly answer: Promise<TitleChoice>;
  private answered: (c: TitleChoice) => void = () => {};
  private over = false;

  /** This start's draw: today's date and how many titles were shown before (kept in the browser). */
  static drawToday(): TitleDraw {
    const n = Number(loadLocal(COUNTER) ?? 0) || 0;
    saveLocal(COUNTER, n + 1);
    return drawTitle(titleSeed(dayOf(new Date()), n));
  }

  constructor(draw: TitleDraw, private readonly sound: Sound, menus: TitleMenus, readonly calm: boolean) {
    this.draw = draw;
    console.info(`[title] ${draw.still}, ${draw.weather}, ${draw.hour.toFixed(1)} h`);
    this.answer = new Promise((r) => { this.answered = r; });
    this.screen = new TitleScreen(draw, { start: (p) => this.choose({ kind: 'new', people: p }), settings: () => menus.openSettings(), news: () => menus.whatsNew(), toggleSound: () => menus.toggleSound(), sound }, calm);
    // The way in is made now, hidden: its pictures load and its shaders build while the title shows.
    this.tunnel = new Tunnel(`${import.meta.env.BASE_URL}title/${draw.still}.webp`, calm);
    sound.playMusic('music/title');
    // Sound is allowed after the first press, which also opens the title.
    const firstPress = () => {
      sound.allow();
      this.screen.wake();
    };
    this.screen.root.ownerDocument.addEventListener('pointerdown', firstPress, { once: true });
    this.screen.root.ownerDocument.addEventListener('keydown', firstPress, { once: true });
  }

  /** A saved game exists: the menu offers to continue it. */
  offerContinue(label: string): void {
    this.screen.offerContinue(label, () => this.choose({ kind: 'continue' }));
  }

  /** What the player chose (New game or Continue); the world is built for it once, after. */
  choice(): Promise<TitleChoice> {
    return this.answer;
  }

  /** True while the title (or its tunnel) holds the view: the game is not yet in play. */
  get holding(): boolean { return !this.over; }

  /** Each frame while active (before the game's own update). */
  beat(dt: number): void {
    this.sound.tick(dt);
  }

  // The loading screen's part (main.ts): before the choice on the title's build line, after it under the tunnel.
  set(step: string): void {
    if (this.chosen) this.tunnel.set(step);
    else this.screen.set(step);
  }

  done(): void {
    this.screen.done();
  }

  fail(title: string, detail: string): void {
    this.screen.fail(title, detail);
    this.tunnel.failWith(title, detail);
  }

  /** The world is built: the tunnel rushes to its end and bursts into light, and the game begins under it. */
  worldReady(begin: () => void): void {
    this.sound.fadeMusic(0, 6, true);
    if (!this.calm) this.sound.play('dive');
    this.tunnel.finish(() => {
      this.over = true;
      begin();
    });
  }

  private choose(c: TitleChoice): void {
    if (this.chosen || this.screen.leaving) return;
    this.chosen = c;
    this.screen.leave();
    // Into the way: it fades in over the title, which then goes.
    this.tunnel.appear(() => this.screen.close());
    this.answered(c);
  }
}
