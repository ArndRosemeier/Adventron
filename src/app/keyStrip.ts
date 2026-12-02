/**
 * The keys taught (convenience over realism, Arnd 2 Dec): for the first minutes of play a small column at the top left
 * of the screen names the keys a newcomer needs (walking, looking, talking, searching, the map, the journal, the pack,
 * speaking, the settings), each by the key it is bound to now; a key leaves the strip once it has been used, for good
 * (kept in this browser). And whenever someone is near enough to talk with, a prompt names them and the talk key, so
 * the player knows who T will greet. Never in anyone's mouth: this is the game's own help, not the world's (A4, A7).
 */
import './hud.css';
import { keyLabel, type Bindings } from '../input/controls';
import { hintOf, hintsLeft } from '../input/taught';
import { onKeyDown } from '../input/keys';
import { loadLocal, saveLocal } from '../persist/local';
import { el } from './dom';

/** Seconds of play the strip stays up in one sitting (it comes back next time for what was not used yet). */
const STRIP_FOR = 360;
const KEPT = 'taught';

export class KeyStrip {
  private readonly strip = el('div', { id: 'key-strip' });
  private readonly prompt = el('div', { id: 'talk-prompt' });
  private readonly learned: Set<string>;
  private shownFor = 0;
  private drawn = '';
  private promptFor = '';

  constructor(canvas: HTMLCanvasElement, private readonly bindings: () => Bindings) {
    const kept = loadLocal(KEPT);
    this.learned = new Set(Array.isArray(kept) ? kept.filter((x): x is string => typeof x === 'string') : []);
    document.body.append(this.strip, this.prompt);
    onKeyDown((e) => { if (!e.repeat) this.learn(hintOf(this.bindings(), e.code)); }, true);
    // Looking about: the mouse held and moved over the game.
    canvas.addEventListener('pointermove', (e) => { if (e.buttons) this.learn('look'); });
  }

  private learn(id: string | null): void {
    if (!id || this.learned.has(id)) return;
    this.learned.add(id);
    saveLocal(KEPT, [...this.learned].sort());
  }

  /**
   * Each frame: the strip while `playing` in the first minutes and anything is left to teach; the prompt names
   * `talkTo` (whom the talk key would greet; null: nobody near, or a window is open).
   */
  showFor(dt: number, playing: boolean, talkTo: string | null): void {
    const b = this.bindings();
    if (playing) this.shownFor += dt;
    const left = playing && this.shownFor < STRIP_FOR ? hintsLeft(b, this.learned) : [];
    const key = left.map((h) => `${h.id}:${h.keys.join(',')}`).join(' ');
    if (key !== this.drawn) {
      this.drawn = key;
      this.strip.replaceChildren(...left.map((h) => el('span', { className: 'hint' }, ...h.keys.map((k) => el('kbd', { textContent: k })), ` ${h.label}`)));
      this.strip.classList.toggle('on', left.length > 0);
    }
    const talk = playing && talkTo ? `${keyLabel(b.talk[0] || b.talk[1])}|${talkTo}` : '';
    if (talk !== this.promptFor) {
      this.promptFor = talk;
      if (talk) this.prompt.replaceChildren(el('kbd', { textContent: talk.split('|')[0] }), ` Talk to ${talkTo}`);
      this.prompt.classList.toggle('on', !!talk);
    }
  }
}
