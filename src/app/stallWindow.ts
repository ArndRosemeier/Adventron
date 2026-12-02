/**
 * A market stall's counter as a window (people/stalls.ts, game/deals.ts): what its keeper has out today, each at its
 * price and how many are left; what of the hero's pack the keeper would buy, each at what they would pay; the hero's
 * purse and the keeper's. A click buys one or sells it, the keeper says so in their own words (over their head and in
 * the chat) and the coins ring. Opened from a talk with someone keeping their stall ("Let me see your wares.").
 */
import type { Thing, Things } from '@futuremagic/things';
import type { MarketDef, SettingModule, WareDef } from '../setting/contract';
import type { Character } from '../game/character';
import { buy, offerFor, priceOf, sell, type Deal } from '../game/deals';
import { coinText, plainItem, type Item } from '../game/items';
import { lotsOf, purseOf } from '../people/stalls';
import { el } from './dom';
import { itemCard } from './itemCard';
import { BodyWindow, type WindowHost } from './window';

export interface StallHost extends WindowHost {
  /** The keeper says this (over their head, in the chat). */
  say(keeper: string, text: string): void;
  /** Coins changed hands. */
  coins(): void;
  /** What the hero carries changed (the action bar's draughts, the pack). */
  changed(): void;
}

/** The stall open now: whose, what it sells, its thing in its town's store, the day it is. */
interface Open {
  readonly keeper: string;
  readonly name: string;
  readonly ware: WareDef;
  readonly things: Things;
  readonly stall: Thing;
  readonly day: () => number;
}

export class StallWindow extends BodyWindow {
  private at: Open | null = null;
  /** The keeper's last words, shown at the top. */
  private line = '';
  private readonly said = new Map<string, number>();

  constructor(private readonly hero: Character, private readonly setting: SettingModule, private readonly market: MarketDef, private readonly stallHost: StallHost) {
    super('Stall', 'pack stall', null, stallHost);
  }

  /** Stand at `keeper`'s stall (named `name`), selling `ware`: the window opens with their greeting. */
  serve(at: Open): void {
    this.at = at;
    this.line = this.words('open');
    this.stallHost.say(at.keeper, this.line);
    this.setOpen(true);
  }

  /** A line of the deal's words of `kind`, slots filled; the same not twice running. */
  private words(kind: keyof MarketDef['words'], slots: Record<string, string> = {}): string {
    const all = this.market.words[kind];
    const list: readonly string[] = typeof all === 'string' ? [all] : all;
    const n = this.said.get(kind) ?? 0;
    this.said.set(kind, n + 1);
    return list[n % list.length].replace(/\{(\w+)\}/g, (_: string, k: string) => slots[k] ?? '');
  }

  protected closed(): void {
    if (this.at) this.stallHost.say(this.at.keeper, this.words('farewell'));
    this.at = null;
  }

  /** A deal done or not: the keeper's words for it, the coins' ring, and the window drawn again. */
  private dealt(d: Deal, name: string, sold: boolean): void {
    const at = this.at!, price = coinText(d.price);
    if (d.done) { this.line = this.words(sold ? 'sold' : 'bought', { item: name, price }); this.stallHost.coins(); this.stallHost.changed(); }
    else this.line = this.words(d.why === 'dear' ? 'tooDear' : d.why === 'out' ? 'soldOut' : d.why === 'purse' ? 'purseEmpty' : 'notWanted', { item: name, price });
    this.stallHost.say(at.keeper, this.line);
    this.opened();
  }

  protected opened(): void {
    const at = this.at;
    if (!at) return;
    const h = this.hero, cat = this.setting.items, day = at.day(), enter = this.entrances(0.35, 0.05);
    const head = this.pane.querySelector('.head h2');
    if (head) head.textContent = `${at.name}: ${at.ware.noun.replace(/^the /, '')}`;
    const forSale = lotsOf(at.stall, at.ware, day).map((l) => {
      const it = plainItem(cat, l.item), price = priceOf(cat, this.market, l.item, h.speech);
      const c = itemCard(it, this.setting, enter());
      c.append(el('div', { className: 'line price' }, l.left ? `${coinText(price)} · ${l.left} left` : 'sold out'));
      if (l.left) {
        c.classList.add('use');
        c.title = `Buy for ${coinText(price)}`;
        c.addEventListener('click', () => this.dealt(buy(h, cat, this.market, at.ware, at.things, at.stall, l.item, at.day()), it.name, false));
      } else c.classList.add('gone');
      return c;
    });
    const wanted = h.pack.map((it) => [it, offerFor(cat, this.market, at.ware, it, h.speech)] as [Item, number | null]).filter(([, p]) => p !== null);
    const toSell = wanted.map(([it, price]) => {
      const c = itemCard(it, this.setting, enter());
      c.append(el('div', { className: 'line price' }, `${at.name} pays ${coinText(price!)}`));
      c.classList.add('use');
      c.title = `Sell for ${coinText(price!)}`;
      c.addEventListener('click', () => this.dealt(sell(h, cat, this.market, at.ware, at.things, at.stall, it, at.day()), it.name, true));
      return c;
    });
    const purse = purseOf(at.stall, at.ware, day);
    this.fill([
      el('p', { className: 'says' }, el('b', { textContent: `${at.name}: ` }), `“${this.line}”`),
      el('h3', { textContent: 'For sale' }), el('div', { className: 'carried' }, ...forSale),
      el('h3', { textContent: `${at.name} buys` }),
      toSell.length ? el('div', { className: 'carried' }, ...toSell)
        : el('p', { className: 'hint', textContent: at.ware.buys ? `Nothing you carry is wanted here.` : `${at.name} only sells.` }),
      el('p', { className: 'hint', textContent: 'Click a thing to buy it, or something of yours to sell it.' }),
    ], [
      el('span', { textContent: `Your purse: ${coinText(h.coins)}` }),
      ...(at.ware.buys ? [el('span', { textContent: purse > 0 ? `${at.name} has ${coinText(purse)} to buy with today` : `${at.name} has spent all for today` })] : []),
    ]);
  }

  /** The window's shade (to rename its head). */
  private get pane(): HTMLElement { return this.body.closest('.shade') as HTMLElement; }
}
