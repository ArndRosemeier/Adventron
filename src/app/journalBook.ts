/**
 * The journal window (J): what the hero has come to know (game/journal.ts), newest first under four heads: the word
 * they gave, what they were told and overheard, the notices they read, and the people they met. A brass-bound book
 * that swings open (windows.css); what was written since it was last opened carries a ward-lit mark.
 */
import { journalWhen, type Journal, type JournalEntry, type JournalKind } from '../game/journal';
import { keyLabel } from '../input/controls';
import { el } from './dom';
import { BodyWindow, type WindowHost } from './window';

const HEADS: Readonly<Record<JournalKind, string>> = {
  promised: 'Your word given',
  heard: 'Heard',
  read: 'Read',
  met: 'People met',
};

export class JournalBook extends BodyWindow {
  constructor(private readonly journal: Journal, host: WindowHost) {
    super('Journal', 'journal', 'journal', host);
  }

  protected opened(): void {
    const j = this.journal, fresh = new Set(j.entries.slice(j.seen));
    const newest = j.entries[j.entries.length - 1];
    const lead = (e: JournalEntry) => {
      const cls = `lead${fresh.has(e) ? ' new' : ''}${e === newest && fresh.has(e) ? ' newest' : ''}`;
      if (e.kind === 'met') return el('div', { className: cls }, el('h4', { textContent: e.who ?? '' }), ...(e.about ? [el('p', { textContent: e.about })] : []), el('p', { className: 'from', textContent: `${e.text} · ${journalWhen(e.t)}` }));
      const title = e.kind === 'read' ? 'A notice' : e.who ?? '';
      return el('div', { className: cls }, el('h4', { textContent: title }),
        ...(e.about ? [el('p', { className: 'from', textContent: e.kind === 'promised' ? `You said: "${e.about}"` : `You asked: "${e.about}"` })] : []),
        el('p', { textContent: e.kind === 'read' ? e.text : `"${e.text}"` }),
        el('p', { className: 'from', textContent: `${journalWhen(e.t)}${e.marks?.length ? ` · marked on your map (${keyLabel(this.host.bindings.map[0] || this.host.bindings.map[1])})` : ''}` }));
    };
    const parts: Node[] = [];
    for (const kind of ['promised', 'heard', 'read', 'met'] as const) {
      const list = j.of(kind);
      if (list.length) parts.push(el('h3', { textContent: HEADS[kind] }), ...list.map(lead));
    }
    const b = this.host.bindings, key = (a: 'talk' | 'search') => keyLabel(b[a][0] || b[a][1]);
    if (!parts.length) parts.push(el('p', { className: 'hint', textContent: `Nothing written yet. What people tell you, the notices you read and the people you meet are written here: talk to someone (${key('talk')}), or read a notice board (${key('search')} beside it).` }));
    const counts = (['met', 'heard', 'read'] as const).map((k) => `${j.of(k).length} ${k === 'met' ? 'met' : k}`).join(' · ');
    this.fill(parts, [el('span', { textContent: counts })]);
    j.read();
  }
}
