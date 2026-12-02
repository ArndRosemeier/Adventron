/**
 * What Adventron's people can know (plan 2c): the predicates of their beliefs, in @futuremagic/mind's schema. Each
 * claim has its roles, how much it matters (salience), how soon it goes out of date (staleness, game minutes) and
 * how it feels to learn it (appraisal). The things' own predicates (what a thing is, where, whose, its state) come
 * from @futuremagic/things.
 *
 * Entities: people by their id (`brannoc`), the hero as `hero`, places by their area or settlement id, things by
 * their id. Kinds of creature and weather are plain strings.
 */
import type { Schema } from '@futuremagic/mind';
import { THING_PREDICATES } from '@futuremagic/things';

/** How threatening a kind of foe is to learn of, near at hand (0..1). */
export const FOE_THREAT: Readonly<Record<string, number>> = { wolf: 0.35, goblin: 0.55, bandit: 0.6, undead: 0.75, troll: 0.9 };

/**
 * What a kind of foe is taken for in the retelling (@futuremagic/mind's confusables): word that goes from mouth to
 * mouth, and from one settlement to the next, comes to name the raiders wrong now and then.
 */
export const MISTAKEN_FOR: Readonly<Record<string, readonly string[]>> = { goblin: ['bandit'], bandit: ['goblin'], undead: ['troll'], troll: ['undead'] };

export const PEOPLE_SCHEMA: Schema = {
  ...THING_PREDICATES,
  /** Where someone is, last seen. People move about: it is out of date in two hours. */
  located_at: { roles: { subject: 'entity', place: 'entity' }, keyRoles: ['subject'], salience: 0.1, staleness: 120 },
  /** What the sky does over a place (`rain`, `clear`, `storm`): out of date within the hour. */
  weather_at: {
    roles: { place: 'entity', kind: 'string' }, keyRoles: ['place'], salience: 0.05, staleness: 45,
    appraisal: { valence: (a) => (a.kind === 'storm' ? -0.2 : a.kind === 'rain' ? -0.05 : 0.05) },
  },
  /** A fight: someone (`who`) against foes of a kind at a place. Frightening by the foe and how near it is. */
  fight_at: {
    roles: { who: 'entity', foe: 'string', place: 'entity' }, keyRoles: ['who', 'place'], salience: 0.7, staleness: 60,
    appraisal: { threat: (a) => FOE_THREAT[String(a.foe)] ?? 0.4 },
  },
  /** Foes of a kind seen at a place. */
  foes_at: {
    roles: { foe: 'string', place: 'entity' }, keyRoles: ['foe', 'place'], salience: 0.6, staleness: 24 * 60,
    appraisal: { threat: (a) => FOE_THREAT[String(a.foe)] ?? 0.4 },
  },
  /**
   * Foes of a kind keep at a place (a camp, a den): known from before the game began, by those near it, out on the
   * land or where word gathers (src/people/lore.ts). Long known, so it frightens nobody afresh.
   */
  camp_at: { roles: { foe: 'string', place: 'entity' }, keyRoles: ['place'], salience: 0.3, staleness: 90 * 24 * 60 },
  /** Someone not from here came by (the hero, a carter). */
  stranger_at: { roles: { who: 'entity', place: 'entity' }, keyRoles: ['who'], salience: 0.25, staleness: 6 * 60 },
  /** Someone's thing is lost (false: it is back with them). Sad for its owner and those who like them. */
  lost: { roles: { thing: 'entity', owner: 'entity' }, keyRoles: ['thing'], salience: 0.35, staleness: 10 * 24 * 60 },
  /** Someone picked up someone's lost thing. */
  found: { roles: { thing: 'entity', who: 'entity', owner: 'entity' }, keyRoles: ['thing'], salience: 0.4, staleness: 10 * 24 * 60 },
  /** A notice on the inn's board: who pinned it and what it is about. */
  /** A house wants hands (its keeper `by` asked on the board). */
  hands_wanted: { roles: { place: 'entity', by: 'entity' }, keyRoles: ['place'], salience: 0.3, staleness: 10 * 24 * 60 },
  /** Someone works at a house they do not live in (took on its work). */
  works_at: { roles: { who: 'entity', place: 'entity' }, keyRoles: ['who'], salience: 0.2, staleness: Infinity },
  notice_of: { roles: { notice: 'entity', author: 'entity', about: 'entity' }, keyRoles: ['notice'], salience: 0.3, staleness: 10 * 24 * 60 },
  // ---- troubles that grow into deeds (src/people/goals.ts)
  /** Someone was taken by foes of a kind (false: they are free again). Dreadful for those who love them. */
  taken: {
    roles: { who: 'entity', by: 'string' }, keyRoles: ['who'], salience: 0.9, staleness: 30 * 24 * 60,
    appraisal: { valence: -0.6, threat: (a) => FOE_THREAT[String(a.by)] ?? 0.4 },
  },
  /** Someone freed one who was held (the hero, or anyone): good to hear for those who love them. */
  freed: { roles: { who: 'entity', whom: 'entity' }, keyRoles: ['whom'], salience: 0.7, staleness: 30 * 24 * 60, appraisal: { valence: 0.3 } },
  /** Where someone taken is held (false: not there). */
  held_at: { roles: { who: 'entity', place: 'entity' }, keyRoles: ['who'], salience: 0.8, staleness: 10 * 24 * 60 },
  /** Someone asked for help with someone taken. */
  asked_help: { roles: { asker: 'entity', who: 'entity', by: 'string' }, keyRoles: ['asker', 'who'], salience: 0.7, staleness: 10 * 24 * 60 },
  /** Someone set out after someone taken. */
  going_after: { roles: { who: 'entity', about: 'entity' }, keyRoles: ['who', 'about'], salience: 0.6, staleness: 3 * 24 * 60 },
  /** Someone was talked out of going after someone taken (by whom). */
  talked_out: { roles: { who: 'entity', about: 'entity', by: 'entity' }, keyRoles: ['who', 'about'], salience: 0.4, staleness: 3 * 24 * 60 },
  /** Someone asked around after someone taken. */
  asked_round: { roles: { who: 'entity', about: 'entity' }, keyRoles: ['who', 'about'], salience: 0.2, staleness: 24 * 60 },
  /** Someone is gone from home and nobody there knows where (false: they are back). */
  missing: { roles: { who: 'entity' }, keyRoles: ['who'], salience: 0.6, staleness: 10 * 24 * 60, appraisal: { valence: -0.3 } },
  /** Someone brought word of someone's trouble to their house. */
  brought_word: { roles: { who: 'entity', about: 'entity' }, keyRoles: ['who', 'about'], salience: 0.2, staleness: 10 * 24 * 60 },
  /** Someone looked for something along the ways they walked. */
  looked: { roles: { who: 'entity', about: 'entity' }, keyRoles: ['who', 'about'], salience: 0.15, staleness: 3 * 24 * 60 },
  /** Someone asked whoever kept their thing for it back. */
  asked_back: { roles: { who: 'entity', thing: 'entity' }, keyRoles: ['who', 'thing'], salience: 0.3, staleness: 5 * 24 * 60 },
  /** Someone kept what another lost and would not give it back. A wrong: bad to learn for those who like the loser. */
  refused: {
    roles: { who: 'entity', owner: 'entity', thing: 'entity' }, keyRoles: ['who', 'thing'], salience: 0.6, staleness: 20 * 24 * 60,
    appraisal: { valence: -0.3 },
  },
  /** Two had words (`a` came to `b`'s door over a wrong). */
  quarrel: { roles: { a: 'entity', b: 'entity' }, keyRoles: ['a', 'b'], salience: 0.5, staleness: 5 * 24 * 60, appraisal: { valence: -0.2 } },
  /** Someone spoke ill of another where people gather. */
  spoke_of: { roles: { who: 'entity', about: 'entity' }, keyRoles: ['who', 'about'], salience: 0.3, staleness: 5 * 24 * 60 },
  /** A house's store of something runs short (`store`: the thing that holds it; false: filled again). */
  short: { roles: { store: 'entity', what: 'string' }, keyRoles: ['store'], salience: 0.35, staleness: 4 * 24 * 60 },
  /** Someone of the house is seeing to a store that ran short. */
  seen_to: { roles: { store: 'entity' }, keyRoles: ['store'], salience: 0.2, staleness: 24 * 60 },
  /** Someone asked a dealer to bring what a store is short of (false: brought). */
  order: { roles: { dealer: 'entity', what: 'string', store: 'entity' }, keyRoles: ['dealer', 'store'], salience: 0.4, staleness: 3 * 24 * 60 },
  /** Someone took up something to fight with. */
  armed: { roles: { who: 'entity' }, keyRoles: ['who'], salience: 0.3, staleness: 3 * 24 * 60 },
  // ---- adventuring (plan 4b, src/people/calling.ts)
  /** Someone took up adventuring, and why (`why:coin`, `why:cause`, `why:fame`, `why:restless`). */
  took_up: { roles: { who: 'entity', why: 'entity' }, keyRoles: ['who'], salience: 0.45, staleness: 30 * 24 * 60 },
  /** Someone gave it up, and why (`why:hurt`, `why:made_name`, `why:had_enough`, `why:home`). */
  gave_up: { roles: { who: 'entity', why: 'entity' }, keyRoles: ['who'], salience: 0.4, staleness: 30 * 24 * 60 },
  /** Someone beat foes of a kind at a place: good to hear for those who like them, and the foes are fewer. */
  beat: {
    roles: { who: 'entity', foe: 'string', place: 'entity' }, keyRoles: ['who', 'place'], salience: 0.55, staleness: 10 * 24 * 60,
    appraisal: { valence: 0.2 },
  },
  /** Someone came home wounded by foes of a kind. */
  /** Someone found another lying hurt out at a place and brought them in (the hero, fallen). */
  brought_in: { roles: { who: 'entity', whom: 'entity', place: 'entity' }, keyRoles: ['who', 'whom'], salience: 0.6, staleness: 20 * 24 * 60, appraisal: { valence: 0.1 } },
  /** Someone threw in with another to go out together (plan 4c). */
  joined: { roles: { who: 'entity', with: 'entity' }, keyRoles: ['who'], salience: 0.35, staleness: 30 * 24 * 60 },
  /** Someone went their own way from those they went out with, and why (`why:hurt`, `why:quarrel`, `why:called_home`). */
  left: { roles: { who: 'entity', with: 'entity', why: 'entity' }, keyRoles: ['who'], salience: 0.4, staleness: 30 * 24 * 60 },
  wounded: { roles: { who: 'entity', by: 'string' }, keyRoles: ['who'], salience: 0.55, staleness: 10 * 24 * 60, appraisal: { valence: -0.3 } },
};

/**
 * What is worth taking to another settlement (plan 3e): news of people and of the land, which a traveller tells where
 * they come. Not where a town's things stand, its stores, its notices or who works where: those are its own.
 */
export const TRAVELS: ReadonlySet<string> = new Set([
  'fight_at', 'foes_at', 'camp_at', 'stranger_at', 'lost', 'found', 'taken', 'freed', 'held_at', 'asked_help', 'going_after', 'talked_out', 'missing', 'refused', 'quarrel', 'spoke_of',
  'took_up', 'gave_up', 'beat', 'wounded', 'joined', 'left', 'brought_in',
]);
