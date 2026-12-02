/**
 * Dealing at a market stall (people/stalls.ts): the hero buys what a stall has out at its worth, and sells what its
 * keeper wants for a share of what it is worth; a smooth tongue (speech) pays a little less and is paid a little more.
 * What is bought leaves the stall's counter for the day; what is sold is paid from its keeper's purse for the day.
 * A household's keepsake (D62) and the portal stone are never sold. Pure.
 */
import type { Things, Thing } from '@futuremagic/things';
import type { ItemCatalog, MarketDef, Rarity, WareDef } from '../setting/contract';
import { defOf, findDef, plainItem, type Item } from './items';
import { condition } from './upkeep';
import { lotsOf, payOut, purseOf, sellOne } from '../people/stalls';
import type { Character } from './character';

/** How much more a better-made thing is worth than a common one of its kind. */
const RARITY_WORTH: Readonly<Record<Rarity, number>> = { common: 1, uncommon: 2.5, rare: 6, legendary: 15 };

/** A worn thing is worth this much less at its worst (broken). */
const WORN_LESS = 0.5;

/** How far a smooth tongue goes (0..1): speech as a share of 100. */
const tongue = (speech: number) => Math.max(0, Math.min(1, speech / 100));

/** What `it` is worth (copper): its kind's worth, more for finer make, less for wear. */
export function worthOf(cat: ItemCatalog, it: Item): number {
  const d = findDef(cat, it.def);
  if (!d) return 0;
  return d.value * RARITY_WORTH[it.rarity] * (1 - WORN_LESS * (1 - condition(it)));
}

/** What one pays for one of `item` at a stall (copper), with `speech`. */
export function priceOf(cat: ItemCatalog, market: MarketDef, item: string, speech: number): number {
  return Math.max(1, Math.round(defOf(cat, item).value * (1 - market.speechShare * tongue(speech))));
}

/** Does the keeper of a stall of `ware` buy `it`? */
export function wants(cat: ItemCatalog, ware: WareDef, it: Item): boolean {
  const d = findDef(cat, it.def);
  if (!d || it.keepsake || d.portal || !(d.value > 0)) return false;
  return !!ware.buys && ((ware.buys.kinds ?? []).includes(d.kind) || (ware.buys.items ?? []).includes(d.id));
}

/** What the keeper of a stall of `ware` pays for `it` (copper), with `speech`; null: they do not buy it. */
export function offerFor(cat: ItemCatalog, market: MarketDef, ware: WareDef, it: Item, speech: number): number | null {
  if (!wants(cat, ware, it)) return null;
  return Math.max(1, Math.floor(worthOf(cat, it) * market.buyShare * (1 + market.speechShare * tongue(speech))));
}

/** How a deal went: done (and for how much), or why not. */
export type Deal = { readonly done: true; readonly price: number; readonly item: Item } | { readonly done: false; readonly why: 'dear' | 'out' | 'unwanted' | 'purse'; readonly price: number };

/** The hero buys one of `item` from stall `stall` (its things store `things`) on day `day`. */
export function buy(hero: Character, cat: ItemCatalog, market: MarketDef, ware: WareDef, things: Things, stall: Thing, item: string, day: number): Deal {
  const price = priceOf(cat, market, item, hero.speech);
  if (!(lotsOf(stall, ware, day).find((l) => l.item === item)?.left)) return { done: false, why: 'out', price };
  if (hero.coins < price) return { done: false, why: 'dear', price };
  sellOne(things, stall, ware, item, day);
  hero.coins -= price;
  const it = plainItem(cat, item);
  hero.pack.push(it);
  return { done: true, price, item: it };
}

/** The hero sells `it` (from their pack) to the keeper of stall `stall` on day `day`. */
export function sell(hero: Character, cat: ItemCatalog, market: MarketDef, ware: WareDef, things: Things, stall: Thing, it: Item, day: number): Deal {
  const price = offerFor(cat, market, ware, it, hero.speech);
  if (price === null) return { done: false, why: 'unwanted', price: 0 };
  const i = hero.pack.indexOf(it);
  if (i < 0) return { done: false, why: 'unwanted', price };
  if (price > purseOf(stall, ware, day) || !payOut(things, stall, ware, price, day)) return { done: false, why: 'purse', price };
  hero.pack.splice(i, 1);
  hero.coins += price;
  return { done: true, price, item: it };
}
