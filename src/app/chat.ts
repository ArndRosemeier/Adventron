/**
 * The local chat (plan A8, 3d): a transcript of what is said within earshot (the hero's words, people's barks and
 * talk), a line the player can type into (Enter), and while the hero talks with someone, what the hero can say
 * (A12: guided, a click or a number key). There are no global channels: what is out of earshot is not written down.
 */
import './chat.css';
import { onKeyDown } from '../input/keys';
import { el } from './dom';

/** Lines kept in the transcript. */
const KEPT = 80;
/** Seconds without a new line before the transcript dims. */
const IDLE = 12;

export interface ChatHost {
  /** The game stops taking keys while the player types (or is in a talk's choices). */
  paused(on: boolean): void;
  /** A typed line, said by the hero. */
  typed(text: string): void;
}

export class LocalChat {
  private readonly log = el('div', { className: 'log', role: 'log' });
  private readonly choices = el('div', { className: 'choices' });
  private readonly input = el('input', { type: 'text', maxLength: 140, placeholder: 'Say something (Enter)', spellcheck: false, autocomplete: 'off' });
  /** The combat log (A8, 4d): the hero's fights, a line a blow, on its own tab. */
  private readonly fights = el('div', { className: 'log fights', role: 'log' });
  private readonly talkTab = el('button', { type: 'button', className: 'on', textContent: 'Talk' });
  private readonly fightTab = el('button', { type: 'button', textContent: 'Fight' });
  private readonly tabs = el('div', { className: 'tabs' }, this.talkTab, this.fightTab);
  private readonly root = el('div', { className: 'chat talk idle' }, this.tabs, this.log, this.fights, this.choices, this.input);
  /** The tab the player picked (null: the log shows the fight while one goes on, the talk otherwise). */
  private picked: 'talk' | 'fight' | null = null;
  private picks: (() => void)[] = [];
  private quiet = 0;
  private typing = false;

  constructor(private readonly host: ChatHost) {
    document.body.append(this.root);
    // Capture phase, before the game's own keys: Enter opens the line; while typing, the game sees no key.
    onKeyDown((e) => {
      if (e.target === this.input) {
        e.stopImmediatePropagation();
        if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault();
          const text = this.input.value.trim();
          this.input.value = '';
          this.input.blur();
          if (text) this.host.typed(text);
        } else if (e.code === 'Escape') { e.preventDefault(); this.input.value = ''; this.input.blur(); }
        return;
      }
      if (e.repeat || document.querySelector('.shade.open')) return;
      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); this.input.focus(); return; }
      // In a talk the number keys pick what to say (0 the tenth).
      if (this.root.classList.contains('talking') && /^Digit[0-9]$/.test(e.code)) {
        const pick = this.picks[(Number(e.code.slice(5)) + 9) % 10];
        if (pick) { e.preventDefault(); e.stopImmediatePropagation(); pick(); }
      }
    }, true);
    this.talkTab.addEventListener('click', () => { this.picked = this.picked === 'talk' ? null : 'talk'; this.show(this.picked ?? 'talk'); this.talkTab.blur(); });
    this.fightTab.addEventListener('click', () => { this.picked = this.picked === 'fight' ? null : 'fight'; this.show(this.picked ?? 'talk'); this.fightTab.blur(); });
    this.input.addEventListener('focus', () => { if (!this.typing) { this.typing = true; this.root.classList.add('open'); this.host.paused(true); } });
    this.input.addEventListener('blur', () => { if (this.typing) { this.typing = false; this.root.classList.remove('open'); this.host.paused(false); } });
  }

  /** `name` said `text` (`hero`: the player's own words; `far`: heard at the edge of earshot). */
  heard(name: string, text: string, kind: 'say' | 'hero' | 'far' = 'say'): void {
    const p = el('p', { className: kind === 'say' ? '' : kind }, el('b', { textContent: `${name}: ` }), text);
    const atEnd = this.log.scrollTop + this.log.clientHeight >= this.log.scrollHeight - 4;
    this.log.append(p);
    while (this.log.childElementCount > KEPT) this.log.firstElementChild!.remove();
    if (atEnd) this.log.scrollTop = this.log.scrollHeight;
    this.quiet = 0;
    this.root.classList.remove('idle');
  }

  /** A line of the combat log (app/combatLog.ts); while a fight goes on the log shows it, unless the player picked a tab. */
  fought(line: { readonly text: string; readonly kind: string }): void {
    const atEnd = this.fights.scrollTop + this.fights.clientHeight >= this.fights.scrollHeight - 4;
    this.fights.append(el('p', { className: line.kind, textContent: line.text }));
    while (this.fights.childElementCount > KEPT) this.fights.firstElementChild!.remove();
    if (atEnd) this.fights.scrollTop = this.fights.scrollHeight;
    this.quiet = 0;
    this.root.classList.remove('idle');
    if (!this.picked) this.show('fight');
  }

  /** A fight began or ended: the log follows it, unless the player picked a tab. */
  battle(on: boolean): void {
    if (!this.picked) this.show(on ? 'fight' : 'talk');
  }

  private show(tab: 'talk' | 'fight'): void {
    this.root.classList.toggle('fighting', tab === 'fight');
    this.talkTab.classList.toggle('on', tab === 'talk');
    this.fightTab.classList.toggle('on', tab === 'fight');
  }

  /** The combat log, oldest first (the checks read it). */
  get fightLines(): string[] { return [...this.fights.children].map((p) => p.textContent ?? ''); }

  /** What the hero can say in a talk (null: not in one). Each is a click or its number key. */
  showChoices(options: readonly { readonly label: string; readonly pick: () => void }[] | null): void {
    this.choices.replaceChildren(...(options ?? []).map((o, i) => {
      const b = el('button', { type: 'button' }, el('span', { textContent: `${(i + 1) % 10}.` }), o.label);
      b.addEventListener('click', () => { o.pick(); b.blur(); });
      return b;
    }));
    this.picks = (options ?? []).map((o) => o.pick);
    this.root.classList.toggle('talking', !!options);
    if (options) { this.quiet = 0; this.root.classList.remove('idle'); }
  }

  /** The transcript, oldest first (the checks read it). */
  get lines(): string[] { return [...this.log.children].map((p) => p.textContent ?? ''); }

  /** Each frame: the transcript dims after a while with nothing said. */
  tick(dt: number): void {
    this.quiet += dt;
    if (this.quiet > IDLE && !this.typing && !this.root.classList.contains('talking')) this.root.classList.add('idle');
  }
}
