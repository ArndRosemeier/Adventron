/**
 * What the hero finds when they search (G) where no fight or camp has anything to give: always a line, so the key is
 * never dead. A notice board is read (each notice also goes into the journal), something dropped is seen for what it
 * is, the town's fixtures (a stall, the well) and the house's things (a bench, a keg) are named, and otherwise the
 * hero looks about and finds nothing. Plain words, so it is tested without a browser.
 */
import { cap } from './words';

/** A notice on a board: who pinned it and what for (a lost thing's kind, or a call for hands). */
export interface NoticeSeen {
  readonly author: string;
  /** The lost thing's kind (`coins`, `pipe`, `keys`), or null for a call for hands. */
  readonly lost: string | null;
}

export type Found =
  | { readonly kind: 'board'; readonly notices: readonly NoticeSeen[] }
  | { readonly kind: 'dropped'; readonly what: string }
  | { readonly kind: 'fixture'; readonly what: string }
  | { readonly kind: 'thing'; readonly what: string; readonly owner?: string };

/** How a kind of thing is named (else its kind, its dashes as spaces). */
const NAMES: Readonly<Record<string, string>> = {
  coins: 'a purse of coins', pipe: 'a clay pipe', keys: 'a ring of keys',
  stall: 'a market stall', fishstall: 'a fish stall', well: 'the well', bench: 'a bench', table: 'a table', barrel: 'a barrel',
  forge: 'a forge', anvil: 'an anvil', quench: 'a quenching tub', oven: 'an oven', workbench: 'a workbench', trough: 'a trough',
  woodpile: 'a woodpile', chopblock: 'a chopping block', garden: 'a garden', washline: 'a washing line', chickens: 'the hens',
  grave: 'a grave', offering: 'an offering stone', field: 'a field', paddock: 'a paddock gate', hayrack: 'a hay rack',
  crane: 'the quay crane', cargo: 'stacked cargo', nets: 'nets drying on their racks',
  'long-table': 'a long table', 'bar-stool': 'a stool', keg: 'a keg', settle: 'the settle', bar: 'the bar', 'back-shelf': 'a shelf of mugs and jugs',
  firewood: 'firewood by the hearth', hearth: 'the hearth', bed: 'a bed', chest: 'a chest', 'coat-pegs': 'the coat pegs',
};

/** "a market stall" for a kind. */
export function nameOf(kind: string): string {
  return NAMES[kind] ?? `a ${kind.replace(/[-_]/g, ' ')}`;
}

const bare = (kind: string) => nameOf(kind).replace(/^(a|an|the) /, '');

/** What a notice says, in the words pinned up. */
export function noticeText(n: NoticeSeen): string {
  return n.lost ? `Lost: ${bare(n.lost)}. Whoever finds it, bring it to ${n.author}.` : `Hands wanted. Ask ${n.author}.`;
}

/** What `found` comes to, in one line (null: nothing near). */
export function searchLine(found: Found | null): string {
  if (!found) return 'You look about you, but there is nothing here to take.';
  switch (found.kind) {
    case 'board':
      return found.notices.length
        ? `You read the notice board. ${found.notices.slice(0, 3).map(noticeText).join(' ')}${found.notices.length > 3 ? ' And more besides.' : ''}`
        : 'The notice board is bare: nobody wants anything just now.';
    case 'dropped':
      return `${cap(nameOf(found.what))} lies here, dropped. Someone will be missing it.`;
    case 'fixture':
      return FIXTURE_LINES[found.what] ?? `${cap(nameOf(found.what))}. Nothing here is yours to take.`;
    case 'thing': {
      // (A stall is a stall whether the town's or a keeper's: what is on it is for sale.)
      const own = FIXTURE_LINES[found.what];
      if (own && found.owner) return own.replace(/^(A|An|The) /, `${found.owner}'s `);
      return own ?? `${cap(nameOf(found.what))}${found.owner ? `, ${found.owner}'s` : ''}. Nothing here is yours to take.`;
    }
  }
}

const FIXTURE_LINES: Readonly<Record<string, string>> = {
  stall: 'A market stall. Its goods are for sale, not for the taking.',
  fishstall: 'A fish stall. The catch is for sale, not for the taking.',
  well: 'The well. The water is cold and clean.',
  chickens: 'The hens scatter from your hand.',
  grave: 'A grave. You leave it be.',
  offering: 'An offering stone. What lies on it is not yours.',
  washline: 'Someone\'s washing, drying. You leave it be.',
  garden: 'Somebody\'s garden. You keep your hands off it.',
  field: 'A field at work. Nothing of yours grows here.',
};
