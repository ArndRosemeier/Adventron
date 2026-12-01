/**
 * The start town's hand-made people (plan A13, 3c: each with their own writing; the other settlements' people are
 * made from their buildings and the seed, to the same standard: src/people/generate.ts). Phase 2 had
 * the first two: Brannoc, the start town's smith, and his daughter Wenna, who live in the smithy by the road out.
 *
 * Brannoc is a steady, quiet man who does his work well and says little; he frets more than he shows, above all for
 * his girl, who is all the family he has left. Wenna is the opposite: curious, open-handed and talkative, at home at
 * the market and the well, and impatient with the forge's smoke.
 */
import type { InhabitantDef } from '../contract';
import { edge } from './households/edge';
import { innFolk } from './households/inn';
import { market } from './households/market';
import { quay } from './households/quay';

export const inhabitants: readonly InhabitantDef[] = [
  {
    id: 'brannoc', name: 'Brannoc', known: 'the smith', home: { town: 'town:start', building: 'smithy' }, tags: ['smith', 'adult', 'man'], day: 'smith',
    traits: { openness: 0.35, conscientiousness: 0.82, extraversion: 0.28, agreeableness: 0.55, neuroticism: 0.5 },
    knows: [{ other: 'wenna', ties: ['daughter', 'kin', 'household'], liking: 0.9, trust: 0.75, respect: 0.5, familiarity: 1 }],
    voice: {
      pitch: 'low', pace: 'slow',
      manner: 'few words, plain and short; says "aye", never "yes"; talks of iron as of a beast to be handled; softens only for Wenna',
      sayings: ['Iron keeps no secrets.', 'Hot or not at all.'],
      says: {
        greet: ['{them}.', 'Aye, {them}.'],
        greetStranger: ['Mind the sparks.', 'Looking for the smith? You found him.'],
        wellGood: ['Fire draws well. Can\'t ask more.', 'Well enough.'],
        wellLow: ['Tired. Iron doesn\'t care.', 'Been better.'],
        askBack: ['You?'],
        farewell: ['Go careful.', 'Aye.'],
        thanked: ['Aye.', 'No need.'],
        dontKnow: ['Couldn\'t say.', 'Not my business to know.'],
        notFollowing: ['Say it plain.', 'Again? Slower.'],
        sawIt: ['Saw it with my own eyes.'],
        toldBy: ['{who} told me. Can\'t vouch for it.'],
        heard: ['Huh.', 'I\'ll bear it in mind.'],
        musing: ['A good edge takes patience.', 'Coal\'s dear this year.'],
        agree: ['Aye.', 'True enough.'],
        rain: ['Rain\'ll rust the yard.'],
        working: ['Hold still, you.', 'Again.'],
        tired: ['Arm\'s heavy today.'],
        afraid: ['Wenna. Inside. Now.', 'Where\'s my axe...'],
        worried: ['Where\'s that girl got to?'],
        sour: ['Not now.'],
        seeFriend: ['{them}.'],
        strangerNear: ['Hm.'],
      },
      topics: [{ name: 'the forge', why: ['Iron does what you ask, if you ask it right.', 'There\'s honesty in a good hinge.'] }],
    },
  },
  {
    id: 'wenna', name: 'Wenna', known: "the smith's girl", home: { town: 'town:start', building: 'smithy' }, tags: ['adult', 'woman', 'young'], day: 'household',
    traits: { openness: 0.78, conscientiousness: 0.45, extraversion: 0.72, agreeableness: 0.66, neuroticism: 0.32 },
    knows: [{ other: 'brannoc', ties: ['father', 'kin', 'household'], liking: 0.8, trust: 0.85, respect: 0.7, familiarity: 1 }],
    voice: {
      pitch: 'high', pace: 'quick',
      manner: 'quick and warm, runs sentences together, asks questions back, calls her father "Da"; grumbles about smoke',
      sayings: ['Well, I never!', 'Honest to the hearth.'],
      says: {
        greet: ['{them}! There you are.', 'Morning, {them}!'],
        greetStranger: ['Oh, hello! You\'re not from here, are you?', 'New face! Where have you come from?'],
        wellGood: ['Good! The market\'s busy, I love it.', 'Grand, thank you!'],
        wellLow: ['Smoke in my hair again. Da\'s forge.', 'Bit low, truth be told.'],
        askBack: ['And you? How are you keeping?'],
        farewell: ['Mind how you go!', 'See you at the well!'],
        thanked: ['Oh, it\'s nothing!'],
        dontKnow: ['No idea! Ask at the inn, they hear everything.', 'Haven\'t heard a thing about it.'],
        notFollowing: ['Sorry, what was that?', 'You\'ve lost me.'],
        sawIt: ['Saw it myself!'],
        toldBy: ['{who} told me. Don\'t say I said so.'],
        heard: ['Really? Well!', 'Oh! Who\'d have thought?'],
        musing: ['I\'d like to see the sea towns one day.', 'The baker\'s got that look again.'],
        agree: ['That\'s just what I think!'],
        rain: ['Oh, my washing!'],
        morning: ['Lovely morning!'],
        cheerful: ['Fresh bread at the market today!'],
        afraid: ['Da!'],
        worried: ['Da\'s been quiet all day.'],
        seeFriend: ['{them}! Wait up!'],
        strangerNear: ['Who\'s that, then?'],
      },
      topics: [{ name: 'the market', why: ['Everyone passes through. You hear all sorts.'] }],
    },
  },
  // The rest of the start town's people, by where they live (src/setting/classic/households).
  ...market, ...quay, ...edge, ...innFolk,
];
