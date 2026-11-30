/**
 * Creatures of the classic setting (plan 12.1, D29, D43): what lives under the start town first. Each has
 * its power fixed by what it is (`danger`, on the hero's scale: a fresh hero is about 10). Animals and the
 * giants of the far mountains follow with the frontier.
 */
import type { CreatureDef } from '../contract';

export const creatures: readonly CreatureDef[] = [
  {
    id: 'rat', name: 'rat', plural: 'rats', body: { kind: 'rat', length: 0.35, color: '#5a4c40' },
    health: 5, armour: 0, defence: 22, speed: 4.2, senses: { sight: 5, hearing: 14 }, faction: 'vermin', temper: 'skittish', morale: 0.5, pack: true, role: 'swarm', danger: 1.5,
    attacks: [{ name: 'bite', damage: [1, 3], kind: 'bite', reach: 0.45, time: 1.1, prowess: 18 }],
    tell: 'Claws skitter on stone, somewhere ahead.',
  },
  {
    id: 'giant rat', name: 'giant rat', plural: 'giant rats', body: { kind: 'rat', length: 0.95, color: '#4a3e34' },
    health: 18, armour: 0, defence: 16, speed: 4.6, senses: { sight: 6, hearing: 16 }, faction: 'vermin', temper: 'hostile', morale: 0.65, pack: true, role: 'melee', danger: 5,
    attacks: [{ name: 'bite', damage: [2, 6], kind: 'bite', reach: 0.6, time: 1.4, prowess: 24 }],
    loot: 'giant-rat', tell: 'A smell of wet fur and old meat, and something big breathing.',
  },
  {
    id: 'goblin', name: 'goblin', plural: 'goblins', body: { kind: 'humanoid', race: 'goblin', height: 1.25, outfit: 'rags', held: 'knife' },
    health: 20, armour: 1, defence: 18, speed: 4.4, senses: { sight: 9, hearing: 16 }, faction: 'goblins', temper: 'hostile', morale: 0.55, pack: true, role: 'melee', danger: 7,
    attacks: [{ name: 'rusty knife', damage: [2, 6], kind: 'cut', reach: 0.8, time: 1.7, prowess: 22 }],
    loot: 'goblin', tell: 'Whispering in a hissing tongue, and the smell of smoke and turnips.',
    pleas: [
      'No hurt! No hurt Snik! Snik only hungry, only bread, little bread!',
      'Snik go. Snik go far, no come back. Promise-promise.',
      'Big one strong. Snik know. Snik tell you: deeper, worse thing. Old thing. Snik not go there.',
    ],
  },
  {
    id: 'bandit', name: 'smuggler', plural: 'smugglers', body: { kind: 'humanoid', race: 'human', height: 1.78, outfit: 'bandit', held: 'short-sword' },
    health: 34, armour: 2, defence: 22, speed: 4.8, senses: { sight: 11, hearing: 14 }, faction: 'smugglers', temper: 'hostile', morale: 0.6, pack: true, role: 'melee', danger: 11,
    attacks: [{ name: 'short sword', damage: [3, 8], kind: 'cut', reach: 1.0, time: 2.0, prowess: 28 }],
    loot: 'bandit', tell: 'Low voices, a laugh, the clink of a bottle.',
  },
  {
    id: 'giant spider', name: 'giant spider', plural: 'giant spiders', body: { kind: 'spider', length: 1.5, color: '#2c2622' },
    health: 44, armour: 2, defence: 24, speed: 5, senses: { sight: 7, hearing: 12 }, faction: 'vermin', temper: 'hostile', morale: 0.9, pack: false, role: 'melee', danger: 16,
    attacks: [{ name: 'fangs', damage: [5, 10], kind: 'pierce', reach: 0.9, time: 1.7, prowess: 38 }],
    loot: 'web', tell: 'Silk across your face, and a dry ticking from the ceiling.',
  },
  {
    id: 'skeleton', name: 'skeleton', plural: 'skeletons', body: { kind: 'humanoid', race: 'human', height: 1.74, skin: '#d8ccb4', outfit: 'grave', gaunt: true, held: 'arming-sword', bones: true },
    health: 32, armour: 3, defence: 14, speed: 3.6, senses: { sight: 10, hearing: 12 }, faction: 'undead', temper: 'hostile', morale: 1, pack: true, role: 'melee', danger: 11,
    attacks: [{ name: 'rusted sword', damage: [4, 8], kind: 'cut', reach: 1.0, time: 2.0, prowess: 28 }],
    loot: 'grave', tell: 'A dry rattle, like sticks in a sack, and it stops when you stop.',
  },
  {
    id: 'ghoul', name: 'ghoul', plural: 'ghouls', body: { kind: 'humanoid', race: 'umbral', height: 1.7, skin: '#8a9086', outfit: 'grave', gaunt: true },
    health: 58, armour: 2, defence: 24, speed: 4.6, senses: { sight: 8, hearing: 18 }, faction: 'undead', temper: 'hostile', morale: 1, pack: false, role: 'leader', danger: 21,
    attacks: [{ name: 'claws', damage: [5, 11], kind: 'claw', reach: 0.9, time: 1.5, prowess: 40 }],
    loot: 'grave', tell: 'Cold breath on your neck, and the sweet smell of the grave.',
  },
  // The dwarves' wardens at the gate of their hold (plan 11.6): they stand their posts and fight only an
  // outsider who will not turn back (game/hold.ts). Never run, and hard: the hold is no place to brawl.
  {
    id: 'hold-warden', name: 'warden', plural: 'wardens', body: { kind: 'humanoid', race: 'dwarf', height: 1.42, outfit: 'guard', held: 'bearded-axe' },
    health: 74, armour: 5, defence: 34, speed: 4.4, senses: { sight: 32, hearing: 22 }, faction: 'dwarf', temper: 'hostile', morale: 1, pack: true, role: 'melee', danger: 24,
    attacks: [{ name: 'bearded axe', damage: [7, 13], kind: 'cut', reach: 1.0, time: 2.3, prowess: 46 }],
    loot: 'hold', tell: 'Iron on stone, and a horn somewhere above the gate.',
  },
  // The town's own, when raiders come in (D65, R6): its watch, and the able people who take what they hold to a weak foe. They are
  // the townspeople themselves; nobody of them dies of a raid, they are knocked down and get up.
  {
    id: 'watchman', name: 'watchman', plural: 'the watch', body: { kind: 'humanoid', race: 'human', height: 1.78, outfit: 'guard', held: 'arming-sword' },
    health: 42, armour: 3, defence: 30, speed: 5.4, senses: { sight: 40, hearing: 30 }, faction: 'watch', temper: 'hostile', morale: 1, pack: true, role: 'melee', danger: 12,
    attacks: [{ name: 'sword', damage: [4, 9], kind: 'cut', reach: 1.0, time: 1.8, prowess: 34 }],
    tell: 'Boots on the cobbles, and a horn.',
  },
  {
    id: 'townsman', name: 'townsman', plural: 'townsmen', body: { kind: 'humanoid', race: 'human', height: 1.7, outfit: 'guard', held: 'knife' },
    health: 26, armour: 0, defence: 16, speed: 5.0, senses: { sight: 40, hearing: 30 }, faction: 'watch', temper: 'hostile', morale: 1, pack: true, role: 'swarm', danger: 4,
    attacks: [{ name: 'billhook', damage: [2, 6], kind: 'cut', reach: 1.0, time: 2.0, prowess: 20 }],
    tell: 'Shouting, and a pitchfork.',
  },
  // The land around the town (plan 9.3: the world simulation's wild).
  {
    id: 'highwayman', name: 'bandit', plural: 'bandits', body: { kind: 'humanoid', race: 'human', height: 1.8, outfit: 'bandit', held: 'short-sword' },
    health: 34, armour: 2, defence: 22, speed: 5, senses: { sight: 24, hearing: 18 }, faction: 'bandits', temper: 'hostile', morale: 0.55, pack: true, role: 'melee', danger: 11,
    attacks: [{ name: 'short sword', damage: [3, 8], kind: 'cut', reach: 1.0, time: 2.0, prowess: 28 }],
    loot: 'bandit', tell: 'Woodsmoke where no farm is, and a whistle that is not a bird.',
  },
  {
    id: 'cutthroat', name: 'cutthroat', plural: 'cutthroats', body: { kind: 'humanoid', race: 'human', height: 1.84, outfit: 'bandit', held: 'bearded-axe' },
    health: 48, armour: 3, defence: 28, speed: 5.4, senses: { sight: 24, hearing: 18 }, faction: 'cutthroats', temper: 'hostile', morale: 0.8, pack: true, role: 'melee', danger: 18,
    attacks: [{ name: 'axe', damage: [5, 11], kind: 'cut', reach: 1.0, time: 2.2, prowess: 34 }],
    loot: 'bandit', tell: 'Crows lifting from a ditch, and a silence where birds should be.',
  },
  {
    id: 'wolf', name: 'wolf', plural: 'wolves', body: { kind: 'beast', species: 'wolf', length: 1.15, color: '#6e665a' },
    health: 26, armour: 0, defence: 26, speed: 7.5, senses: { sight: 26, hearing: 34 }, faction: 'predators', temper: 'hostile', stalks: { from: 10, secs: 3.5, burst: 1.7, seen: 0.2 }, morale: 0.5, pack: true, role: 'melee', danger: 6,
    attacks: [{ name: 'bite', damage: [3, 7], kind: 'bite', reach: 0.7, time: 1.3, prowess: 30 }],
    loot: 'wolf', tell: 'A howl, far off, and then another, nearer.',
  },
  {
    id: 'boar', name: 'boar', plural: 'boars', body: { kind: 'beast', species: 'boar', length: 1.4, color: '#4a3c30' },
    health: 42, armour: 2, defence: 14, speed: 6.2, senses: { sight: 10, hearing: 20 }, faction: 'beasts', temper: 'neutral', morale: 0.85, pack: false, role: 'melee', danger: 9,
    attacks: [{ name: 'tusks', damage: [4, 9], kind: 'pierce', reach: 0.8, time: 1.8, prowess: 28 }],
    loot: 'boar', tell: 'The earth turned over under the oaks, and a grunting in the undergrowth.',
  },
  // The strand (S9): crabs as big as a dog, sidling out of the wrack at low water. They do not swim: they walk the sea bed, as deep as a swimmer's feet still reach them (`bed`).
  {
    id: 'giant crab', name: 'giant crab', plural: 'giant crabs', body: { kind: 'beast', species: 'crab', length: 1.1, color: '#9a4a2c' },
    health: 26, armour: 3, defence: 12, speed: 3.2, bed: 2.2, senses: { sight: 8, hearing: 10 }, faction: 'vermin', temper: 'hostile', morale: 0.6, pack: true, role: 'melee', danger: 5,
    attacks: [{ name: 'claws', damage: [2, 6], kind: 'pierce', reach: 0.8, time: 1.9, prowess: 22 }],
    loot: 'crab', tell: 'Scratching among the wrack on the strand, and shells that are far too big.',
  },
  {
    // Out in deep water (S9): it circles at its depth and comes up at a hero who swims; it cannot follow into the shallows.
    // Once it bites it fights to the end (a hero cannot swim after a shark that breaks off, PC round 33). It feels a swimmer from farther off than a foe on land sees one (its aggro radius).
    id: 'shark', name: 'shark', plural: 'sharks', body: { kind: 'beast', species: 'shark', length: 3.2, color: '#5c6a72' },
    health: 40, armour: 1, defence: 18, speed: 5.5, senses: { sight: 18, hearing: 30 }, faction: 'predators', temper: 'hostile', aggro: 15, morale: 1, pack: false, role: 'melee', danger: 8,
    attacks: [{ name: 'bite', damage: [4, 9], kind: 'bite', reach: 1.1, time: 1.8, prowess: 28 }],
    loot: 'shark', tell: 'A fin cutting the swell farther out, and then nothing.',
  },
  // The first world's leak makes giants (D67, phase M; Actors' Deform "giant" recipe, never a scaled copy: thicker legs and neck, an old coat, a slow
  // gait). They are meant to awe (Arnd 2026-11-03: "not just a bigger one"): `giant` is how many times the normal animal they are grown, and `length` that
  // times its own (the elk 2.3 m, the tortoise 1.1 m, the wolf 1.15 m, the boar 1.4 m), so an elk stands 8 m at the shoulder with antlers over 14 m, a turtle
  // is a house of a shell, and their blows reach from a head that high. Two are a promise, peaceful and near: a giant elk of the open land and a giant turtle on the strand. They are the great beasts' own
  // faction, at feud with nobody, and placid: they take no notice of a hero so small, are afraid of nothing, and fight only once struck (Arnd
  // 2026-11-03: "they are certainly not afraid"). They walk slowly for their size, as their weight asks, but a 14 m stride covers ground: the elk's
  // roam (a third of its speed) is its own unhurried walk (Actors' `strideSpeed`), so its legs swing as the ground goes by. The two that hunt live only far out (D29), at the
  // danger the land there holds, and never below. Their blows are a giant's, and their danger (the level the target card shows) is what a fight with one is
  // (Arnd 2026-11-04: a turtle read "weaker than you" at level 1 and had health for minutes of blows): the peaceful two are far beyond a fresh hero, and
  // safe only because they never start a fight. test/giants.test.ts holds every beast's danger to its blows and health.
  {
    id: 'giant elk', name: 'giant elk', plural: 'giant elk', body: { kind: 'beast', species: 'elk', length: 13.8, color: '#6e5238', giant: 6 },
    health: 160, armour: 2, defence: 16, speed: 7.5, senses: { sight: 60, hearing: 60 }, faction: 'great', temper: 'placid', morale: 1, pack: false, role: 'melee', danger: 29,
    attacks: [{ name: 'antlers', damage: [13, 24], kind: 'pierce', reach: 3.5, time: 3, prowess: 40 }],
    loot: 'giant-elk', tell: 'Antlers like a dead tree above the grass, and the grass does not move for the wind.',
  },
  {
    id: 'giant turtle', name: 'giant turtle', plural: 'giant turtles', body: { kind: 'beast', species: 'turtle', length: 14, color: '#5a6a40', giant: 12.7, radius: 6.2 },
    health: 140, armour: 7, defence: 6, speed: 1.4, senses: { sight: 30, hearing: 30 }, faction: 'great', temper: 'placid', morale: 1, pack: false, role: 'melee', danger: 44,
    attacks: [{ name: 'beak', damage: [12, 22], kind: 'bite', reach: 2.4, time: 3.5, prowess: 34 }],
    loot: 'giant-turtle', tell: 'A boulder by the water that is, on a closer look, breathing.',
  },
  {
    id: 'giant boar', name: 'giant boar', plural: 'giant boars', body: { kind: 'beast', species: 'boar', length: 9.1, color: '#3a2e24', giant: 6.5 },
    health: 150, armour: 4, defence: 12, speed: 6.6, senses: { sight: 12, hearing: 24 }, faction: 'beasts', temper: 'hostile', morale: 1, pack: false, role: 'melee', danger: 45,
    attacks: [{ name: 'tusks', damage: [16, 30], kind: 'pierce', reach: 3, time: 2.8, prowess: 44 }],
    loot: 'giant-boar', tell: 'Whole oaks rooted up, and a smell like a midden at noon.',
  },
  {
    id: 'giant wolf', name: 'giant wolf', plural: 'giant wolves', body: { kind: 'beast', species: 'wolf', length: 9.2, color: '#5c564c', giant: 8 },
    health: 120, armour: 2, defence: 28, speed: 8.4, senses: { sight: 30, hearing: 38 }, faction: 'predators', temper: 'hostile', morale: 0.9, pack: true, role: 'leader', danger: 35,
    attacks: [{ name: 'bite', damage: [14, 26], kind: 'bite', reach: 3.2, time: 2.2, prowess: 46 }],
    loot: 'giant-wolf', tell: 'A howl that comes up through the soles of your feet.',
  },
  {
    id: 'deer', name: 'deer', plural: 'deer', body: { kind: 'beast', species: 'deer', length: 1.5, color: '#8a6a48' },
    health: 22, armour: 0, defence: 30, speed: 9, senses: { sight: 34, hearing: 40 }, faction: 'prey', temper: 'skittish', wary: 22, morale: 0.2, pack: true, role: 'swarm', danger: 2,
    attacks: [{ name: 'kick', damage: [2, 5], kind: 'blunt', reach: 0.7, time: 1.6, prowess: 18 }],
    loot: 'deer', tell: 'Hoof-prints in the soft ground, and the white of a tail between the trees.',
  },
];
