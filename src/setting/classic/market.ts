/**
 * The market's stalls (the new player's first dealings): what each kind of stall sells and buys, whose household keeps
 * it, how its wares lie out and what its keeper calls to those passing. A town's first stall is its trader's, who buys
 * what an adventurer brings back (a pelt, an old blade, a find); the rest go to the households whose trade fits
 * (people/stalls.ts). Prices are the things' own worth: a keeper pays a share of it for what is brought.
 */
import type { MarketDef } from '../contract';

export const market: MarketDef = {
  buyShare: 0.45,
  speechShare: 0.15,
  wares: [
    {
      id: 'goods', noun: "the trader's stall", trades: ['merchant'], anyone: true, purse: 400, look: 'goods',
      sells: [{ item: 'torch', count: 6 }, { item: 'rope', count: 3 }, { item: 'knife', count: 2 }, { item: 'dagger', count: 1 }, { item: 'buckler', count: 1 }, { item: 'lockpicks', count: 1 }],
      buys: { kinds: ['valuable', 'weapon', 'shield', 'armour', 'tool', 'writing'] },
      cries: ['Rope, torches, honest blades!', 'Bring me what you find out there. I pay fair.', 'Anything to sell? I buy, I sell.', 'Good steel, cheap. Come and look.'],
    },
    {
      id: 'bread', noun: 'the bread stall', trades: ['baker'], purse: 0, look: 'loaves',
      sells: [{ item: 'bread', count: 14 }, { item: 'honey-cake', count: 6 }],
      cries: ['Fresh bread! Still warm!', 'Loaves, two copper a loaf!', 'Honey cakes, sweet as summer!', 'Bread for the road!'],
    },
    {
      id: 'produce', noun: 'the farm stall', trades: ['farmer'], purse: 30, look: 'produce',
      sells: [{ item: 'apples', count: 12 }, { item: 'cheese', count: 6 }],
      buys: { items: ['venison', 'seed-pouch', 'bee-skep'] },
      cries: ['Apples! Sharp and sweet!', 'Good cheese, made this week!', 'Cabbages, turnips, apples!', 'From our own fields, all of it!'],
    },
    {
      id: 'fish', noun: 'the fish stall', on: 'fishstall', trades: ['fisher'], purse: 60, look: 'fish',
      sells: [{ item: 'smoked-fish', count: 10 }, { item: 'crab-meat', count: 3 }],
      buys: { items: ['shark-meat', 'crab-meat', 'turtle-meat', 'shark-tooth', 'crab-shell', 'tackle-roll', 'long-net'] },
      cries: ['Herring! Smoked herring!', 'Fresh off the boats!', 'Crab, sweet crab!', 'Fish for your supper!'],
    },
    {
      id: 'leather', noun: "the cobbler's stall", trades: ['cobbler', 'tanner'], purse: 150, look: 'shoes',
      sells: [{ item: 'boots', count: 2 }, { item: 'gloves', count: 2 }, { item: 'leather-cap', count: 1 }, { item: 'leather-jerkin', count: 1 }],
      buys: { items: ['wolf-pelt', 'deer-hide', 'rat-hide', 'elk-hide', 'giant-pelt', 'boar-tusk', 'cobblers-last'] },
      cries: ['Good boots, stout boots!', 'Gloves and caps, best leather!', 'Hides wanted! Pelts wanted!', 'Shoes mended while you wait!'],
    },
    {
      id: 'cloth', noun: 'the cloth stall', trades: ['weaver', 'tailor', 'dyer'], purse: 120, look: 'cloth',
      sells: [{ item: 'cloak', count: 2 }, { item: 'padded-jack', count: 1 }],
      buys: { items: ['silk', 'loom-shuttle', 'needle-case'] },
      cries: ['Wool and linen, finest weave!', 'Warm cloaks for cold roads!', 'Cloth by the ell!', 'Blue, red, green, all fast colours!'],
    },
    {
      id: 'herbs', noun: "the herbwife's stall", trades: ['herbalist'], purse: 120, look: 'herbs',
      sells: [{ item: 'minor-potion', count: 4 }, { item: 'potion', count: 1 }],
      buys: { items: ['venom-sac', 'herb-book', 'silk'] },
      cries: ['Draughts for what ails you!', 'Salves and simples!', 'Feverfew, comfrey, willow bark!', 'A draught for the road, traveller?'],
    },
    {
      id: 'pots', noun: 'the pot stall', trades: ['potter', 'cooper', 'chandler', 'carpenter'], purse: 40, look: 'pots',
      sells: [{ item: 'torch', count: 5 }, { item: 'rope', count: 2 }],
      buys: { items: ['brewing-crock', 'sourdough-crock', 'carpenters-plane', 'coopers-adze', 'carving-set', 'tool-roll'] },
      cries: ['Jugs, bowls, pots and pans!', 'Candles and torches!', 'Good clay, well fired!', 'Rope, best hemp!'],
    },
  ],
  words: {
    ask: 'Let me see your wares.',
    open: ['Have a look, have a look.', 'All fresh today. What will it be?', 'Take your time. Everything has its price on it.', 'See anything you like?'],
    bought: ['{item}, {price}. Thank you kindly.', 'There you are. {price}, and fair at that.', '{item} for {price}. Enjoy it.', 'A good choice. {price}, if you please.'],
    sold: ['{item}? I\'ll give you {price} for it.', 'Hm. {price} for the {item}, and that\'s generous.', 'Done. {price}, counted out.', '{price}. Pleasure doing business.'],
    tooDear: ['That\'s {price}, and your purse says otherwise.', 'Come back with {price} and it\'s yours.', 'I can\'t let it go for less than {price}.'],
    notWanted: ['I\'ve no use for that.', 'Not something I buy, sorry.', 'Try someone else with that.'],
    purseEmpty: ['I\'ve spent all I had today. Come back tomorrow.', 'My purse is empty till the morning.'],
    soldOut: ['That\'s the last of it gone. More tomorrow.', 'Sold out, I\'m afraid.'],
    farewell: ['Come again.', 'Mind how you go.', 'Good day to you.'],
  },
};
