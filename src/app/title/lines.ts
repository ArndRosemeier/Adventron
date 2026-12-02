/**
 * The title's words: the town crier's tidings and the peoples on the card. All player
 * text of the title lives here, as one table, so a translation replaces this file (plan 17). Tone: warm,
 * a little silly, never mean (plan 12.1). No real-world religion (the Wardens are the setting's own).
 */

/** The town crier's ticker: what the tavern says today. */
export const TIDINGS: readonly string[] = [
  'Dwarf smith denies the anvil is enchanted; anvil declines to comment',
  'Halfling innkeeper reports a record fourth breakfast',
  'Miller swears the river ran uphill on Tuesday, then apologised',
  'Old ward stone near the bridge glowed for an hour; goats unimpressed',
  'Goblins seen buying rope in bulk. Rope merchant: "Not my business"',
  'Elf passing through calls the town "quaint". Town calls the elf "tall"',
  'Shepherd counts his sheep twice, gets two different numbers, blames the fog',
  'Children born with the gift: one keeps setting the porridge on fire',
  'Watch captain asks citizens not to wake anything in the old crypt. Again',
  'Kobolds deny everything, including being kobolds',
  'Baker\'s cat elected to the town council by a margin of one mouse',
  'Mysterious stranger in a hood turns out to be cold, not mysterious',
  'A giant was seen on the far hills. Locals advise not to point',
  'Rest-day gathering at the temple of the five Wardens; bring your own bench',
  'The sealed dwarf hall hums at night. Dwarves: "Yes. And?"',
  'Fisherman claims a sea serpent stole his lunch; serpent unavailable for comment',
  'Wizard\'s apprentice turns a boot into a frog; the frog is wearing the other boot',
];

/** The peoples a game can start with (plan 12.1), each with a small scene and the button's words. */
export interface People {
  readonly id: 'humans' | 'dwarves' | 'halflings' | 'elves';
  /** The hero born to them: Actors' race id (the setting's hero races). */
  readonly race: string;
  readonly name: string;
  readonly scene: string;
  readonly walk: string;
}

export const PEOPLES: readonly People[] = [
  { id: 'humans', race: 'human', name: 'Humans', scene: 'Farmers, traders and stubborn town councils. They built the valley and argue about it daily.', walk: 'Walk with the humans' },
  { id: 'dwarves', race: 'dwarf', name: 'Dwarves', scene: 'Smiths and miners, old allies of men. Their deep halls are sealed, and they will not say why.', walk: 'Walk with the dwarves' },
  { id: 'halflings', race: 'halfling', name: 'Halflings', scene: 'They run the inn, the gossip and most of the breakfasts. Small feet, long memories.', walk: 'Walk with the halflings' },
  { id: 'elves', race: 'elf', name: 'Elves', scene: 'Rare travellers who remember the old realm differently, and politely say so.', walk: 'Walk with the elves' },
];
