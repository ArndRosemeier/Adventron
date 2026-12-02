/**
 * The in-game menu: the version and two buttons in the corner, the settings dialog (Escape, or the
 * button) and "What's new". Plain DOM over the canvas in warded brass (windows.css): the settings unroll
 * like a cartographer's tool roll, What's new opens behind two brass shutters.
 */
import { ACTIONS, bind, keyLabel, RESERVED_KEYS, type Action } from '../input/controls';
import { release, versionLabel } from './release';
import { RANGES, type Settings, type SettingsStore } from './settings';
import { onKeyDown, swallow } from '../input/keys';
import { clock, el } from './dom';
import { params } from './params';
import { entering, shadeAround } from './window';

/** A level shown in percent. */
const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** What the menu needs of the running game. */
export interface MenuHost {
  /** A dialog opened (true) or closed: the game stops taking keys and the mouse meanwhile. */
  paused(open: boolean): void;
  /** The clock, hours 0..24 (not a setting: it only moves the sun now). */
  hour: number;
}

type Layout = ReadonlyMap<string, string> | undefined;

export class Menu {
  private readonly settings: HTMLDivElement;
  private readonly news: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private tab: 'controls' | 'graphics' | 'sound' | 'game' = 'controls';
  /** The key slot waiting for a key press. */
  private rebinding: { action: Action; slot: 0 | 1 } | null = null;
  private layout: Layout;
  private readonly version = el('span', { className: 'version', textContent: `v${versionLabel}` });

  constructor(private readonly store: SettingsStore, private readonly host: MenuHost) {
    const corner = el('div', { id: 'corner' },
      this.version,
      el('button', { textContent: "What's new", onclick: () => this.showDialog('news') }),
      el('button', { textContent: 'Settings', title: 'Escape', onclick: () => this.showDialog('settings') }),
    );
    this.body = el('div', { className: 'body' });
    const tabs = el('div', { className: 'tabs' }, ...(['controls', 'graphics', 'sound', 'game'] as const).map((t) =>
      el('button', { className: 'tab', textContent: t[0].toUpperCase() + t.slice(1), onclick: () => { this.tab = t; this.render(); } })));
    this.settings = this.dialog('Settings', 'settings', tabs, this.body, el('div', { className: 'foot' },
      el('button', { textContent: 'Defaults', onclick: () => { this.store.reset(); this.render(); } }),
      el('button', { textContent: 'Done', onclick: () => this.showDialog(null) }),
    ));
    this.news = this.dialog("What's new", 'news', this.changes());
    document.body.append(corner, this.settings, this.news);
    onKeyDown((e) => this.key(e), true);
    // The keyboard's own letters, where the browser tells them.
    const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }).keyboard;
    void kb?.getLayoutMap?.().then((m) => { this.layout = m; this.render(); }).catch(() => undefined);
  }

  private dialog(title: string, kind: 'settings' | 'news', ...content: Node[]): HTMLDivElement {
    const box = el('div', { className: `panel ${kind}`, role: 'dialog' },
      el('div', { className: 'head' }, el('h2', { textContent: title }), el('button', { className: 'close', textContent: '×', title: 'Close (Escape)', onclick: () => this.showDialog(null) })),
      ...content);
    return shadeAround(box, () => this.showDialog(null), kind === 'news');
  }

  /** The world's seed, shown beside the version once it is built (so a picture of a problem names its world). */
  nameWorld(seed: string): void {
    this.version.textContent = `v${versionLabel} · seed ${seed}`;
  }

  private get open(): boolean {
    return this.settings.classList.contains('open') || this.news.classList.contains('open');
  }

  /** Opens a dialog (or closes them with null). */
  showDialog(which: 'settings' | 'news' | null): void {
    this.rebinding = null;
    const was = { settings: this.settings.classList.contains('open'), news: this.news.classList.contains('open') };
    this.settings.classList.toggle('open', which === 'settings');
    this.news.classList.toggle('open', which === 'news');
    if (which === 'settings') this.render();
    if (which && !was[which]) entering((which === 'settings' ? this.settings : this.news).firstElementChild!);
    this.host.paused(which !== null);
  }

  private key(e: KeyboardEvent): void {
    if (this.rebinding) {
      // The next key goes on the slot: Escape keeps the old one, Backspace and Delete clear it.
      swallow(e);
      const { action, slot } = this.rebinding;
      this.rebinding = null;
      if (e.code === 'Backspace' || e.code === 'Delete') this.store.set({ bindings: bind(this.store.current.bindings, action, slot, '') });
      else if (!RESERVED_KEYS.has(e.code)) this.store.set({ bindings: bind(this.store.current.bindings, action, slot, e.code) });
      this.render();
      return;
    }
    if (e.code === 'Escape' && !e.repeat) {
      // A game window open (the map, the journal): Escape is its, to close it.
      if (!this.open && document.querySelector('.shade.open')) return;
      e.preventDefault();
      this.showDialog(this.open ? null : 'settings');
    }
  }

  /** Draw the open tab again from the current settings. */
  private render(): void {
    const s = this.store.current;
    this.settings.querySelectorAll('.tabs button').forEach((b, i) => b.classList.toggle('on', ['controls', 'graphics', 'sound', 'game'][i] === this.tab));
    const rows: Node[] = [];
    if (this.tab === 'controls') {
      rows.push(
        this.slider('Mouse speed', 'mouseSpeed', 0.05, (v) => `${v.toFixed(2)}×`),
        this.check('Invert mouse up and down', 'invertMouse'),
        el('h3', { textContent: 'Keys' }),
        el('p', { className: 'hint', textContent: 'Click a key, then press the new one. Backspace clears it, Escape keeps it.' }),
        ...ACTIONS.filter((a) => !('debug' in a) || params.fly).map(({ id, label }) => el('div', { className: 'row keys' }, el('span', { textContent: label }),
          ...([0, 1] as const).map((slot) => {
            const waiting = this.rebinding?.action === id && this.rebinding.slot === slot;
            const code = s.bindings[id][slot];
            return el('button', {
              className: `key${waiting ? ' waiting' : ''}${code ? '' : ' free'}`,
              textContent: waiting ? 'Press a key' : keyLabel(code, this.layout) || '–',
              onclick: () => { this.rebinding = { action: id, slot }; this.render(); },
            });
          }))),
        el('p', { className: 'hint', textContent: 'Mouse: right button held looks and turns, left button held looks around, both run, the wheel zooms. Autorun stops with its key again or with forward or back.' }),
      );
    } else if (this.tab === 'graphics') {
      rows.push(
        this.slider('Field of view', 'fov', 1, (v) => `${v.toFixed(0)}°`),
        this.slider('Resolution', 'renderScale', 0.05, pct),
        el('h3', { textContent: 'At the next start' }),
        this.check('Trees', 'trees'),
        this.check('Grass', 'grass'),
        this.check('WebGL 2 instead of WebGPU', 'webgl'),
        el('button', { className: 'wide', textContent: 'Restart now', onclick: () => location.reload() }),
      );
    } else if (this.tab === 'sound') {
      rows.push(
        this.check('Sound off', 'muted'),
        this.slider('All sound', 'volume', 0.05, pct),
        el('h3', { textContent: 'Each kind' }),
        this.slider('Music', 'musicVolume', 0.05, pct),
        this.slider('The world around you', 'worldVolume', 0.05, pct),
        this.slider('Your steps and blows', 'bodyVolume', 0.05, pct),
        this.slider('Menus and notes', 'uiVolume', 0.05, pct),
        el('p', { className: 'hint', textContent: 'The world around you: wind, rain, birds, towns, horses, creatures. Your own: footsteps, swimming, your blows, the doors you open.' }),
      );
    } else {
      const hour = el('input', { type: 'range', min: '0', max: '24', step: '0.25', value: String(this.host.hour) });
      const shown = el('span', { className: 'value', textContent: clock(this.host.hour) });
      hour.oninput = () => { this.host.hour = Number(hour.value); shown.textContent = clock(this.host.hour); };
      rows.push(
        el('label', { className: 'row' }, el('span', { textContent: 'Time of day' }), hour, shown),
        this.slider('Length of a day', 'dayLength', 1, (v) => (v === 0 ? 'clock stopped' : `${v.toFixed(0)} min`)),
        this.check('Names over people and creatures near you', 'names'),
        this.check('Calm motion (a still title, no window shows)', 'calm'),
        this.check('Frame time line (HUD)', 'hud'),
      );
    }
    this.body.replaceChildren(...rows);
  }

  private slider(label: string, key: keyof typeof RANGES, step: number, show: (v: number) => string): HTMLElement {
    const [min, max] = RANGES[key];
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(this.store.current[key]) });
    const value = el('span', { className: 'value', textContent: show(this.store.current[key]) });
    input.oninput = () => { this.store.set({ [key]: Number(input.value) }); value.textContent = show(this.store.current[key]); };
    return el('label', { className: 'row' }, el('span', { textContent: label }), input, value);
  }

  private check(label: string, key: { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]): HTMLElement {
    const input = el('input', { type: 'checkbox', checked: this.store.current[key] });
    input.onchange = () => this.store.set({ [key]: input.checked });
    return el('label', { className: 'row check' }, input, el('span', { textContent: label }));
  }

  private changes(): HTMLElement {
    const list = el('div', { className: 'body news' });
    const entry = (c: { version: string; date: string; text: string }) => el('li', {},
      el('span', { className: 'when', textContent: c.version ? `${c.version} · ${c.date}` : c.date }), el('span', { textContent: c.text }));
    if (release.changes.length) list.append(el('ul', {}, ...release.changes.map(entry)));
    else list.append(el('p', { className: 'hint', textContent: 'No versions yet in this build.' }));
    if (release.earlier.length) list.append(el('h3', { textContent: 'Before 0.001' }), el('ul', {}, ...release.earlier.map(entry)));
    return list;
  }
}

