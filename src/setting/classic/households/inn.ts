/**
 * The start town's inn's household (plan 3b): Tamsin who keeps it, Corwin who cooks and keeps the cellar, and Aldo
 * the potboy. They live above the taproom (they go up its stairs to bed) and work in it: the bar, the tables to
 * clear, the fire, the pot over it. The inn is where word gathers, and Tamsin hears the most of it.
 *
 * Who they are, not what will happen to them: their likings and grudges are only where things start.
 */
import type { InhabitantDef } from '../../contract';
import type { PersonLook } from '../looks';
import { knows } from './kin';

const INN = { town: 'town:start', building: 'inn' } as const;

export const innFolk: readonly InhabitantDef[] = [
  // Tamsin has kept the inn since her husband died of a fever six winters back: warm to everyone and fooled by no one,
  // she remembers every face, every debt and who told her what.
  {
    id: 'tamsin', name: 'Tamsin', known: 'the innkeeper', tags: ['innkeeper', 'inn-staff', 'woman', 'adult'], day: 'innkeeper', home: INN,
    traits: { openness: 0.6, conscientiousness: 0.72, extraversion: 0.8, agreeableness: 0.58, neuroticism: 0.3 },
    knows: [
      knows('corwin', ['kin', 'household', 'brother-in-law'], 0.6, 0.75, 0.55, 1),
      knows('aldo', ['household', 'servant'], 0.65, 0.45, 0.25, 1),
    ],
    voice: {
      pitch: 'middle', pace: 'quick',
      manner: 'brisk and warm, calls everyone "love", always says who told her a thing, never gives credit twice',
      sayings: ['Coin on the bar, love.', 'I hear everything, sooner or later.', 'Wipe your boots.'],
      topics: [
        { name: 'the inn', why: ['Every carter and sailor in the basin drinks here sooner or later.', 'My Harl built that bar with his own hands.'] },
        { name: 'news', why: ['Folk tell an innkeeper what they\'d never tell their mothers.', 'Half of what I hear is wind. The other half is worth knowing.'] },
      ],
      says: {
        greet: ['{them}, love! Your usual?', 'Evening, {them}. Sit, sit.'],
        greetStranger: ['Come in out of the weather. Ale or cider?', 'New face! Sit where you like, love.'],
        wellGood: ['Full house last night. Can\'t complain.', 'Busy, love. Busy is good.'],
        wellLow: ['Run off my feet, and Aldo\'s broken another mug.', 'Quiet night. Too quiet.'],
        askBack: ['And you, love? Eating?'],
        farewell: ['Mind the step!', 'Come back thirsty.'],
        thanked: ['Go on with you.', 'That\'s what I\'m here for.'],
        dontKnow: ['Nobody\'s told me that one yet. Give it a day.', 'Haven\'t heard. Ask me tomorrow.'],
        notFollowing: ['Say again, love? It\'s loud in here.'],
        sawIt: ['Saw it myself, from the door.'],
        toldBy: ['{who} told me, over a mug. Make of it what you will.', 'Heard it from {who}, and they had it fresh.'],
        heard: ['Is that so. I\'ll keep an ear out.', 'Well! That\'ll go round the tables by supper.'],
        musing: ['The cider\'s turning. Corwin swears it isn\'t.', 'Carters are late this week.'],
        agree: ['Right you are, love.'],
        rain: ['Rain fills the tables. I\'ll not complain.'],
        working: ['Two ales for the table by the fire!', 'Aldo! Mugs!'],
        tired: ['My feet. Oh, my feet.'],
        afraid: ['Everyone inside. Bar the door.'],
        worried: ['Where has that boy got to now?'],
        sour: ['Not tonight. I\'ve no patience left.'],
        cheerful: ['Fresh barrel tapped! First mug\'s on the house. Just the one.'],
        seeFriend: ['{them}! Your seat\'s free.'],
        strangerNear: ['A new face. Hm.'],
      },
    },
  },
  // Corwin, her late husband's brother, came to help for a season and stayed: he cooks, keeps the cellar and says as
  // little as he can, with a soft spot for the cat and none for loud drinkers.
  {
    id: 'corwin', name: 'Corwin', known: 'the inn\'s cook', tags: ['cook', 'inn-staff', 'man', 'adult'], day: 'cook', home: INN,
    traits: { openness: 0.3, conscientiousness: 0.68, extraversion: 0.18, agreeableness: 0.4, neuroticism: 0.45 },
    knows: [
      knows('tamsin', ['kin', 'household', 'sister-in-law'], 0.7, 0.8, 0.7, 1),
      knows('aldo', ['household'], 0.35, 0.3, 0.15, 1),
    ],
    voice: {
      pitch: 'low', pace: 'slow',
      manner: 'gruff, answers with a grunt or a word, talks only about food and the cellar, grumbles at noise',
      sayings: ['Stew\'s stew.', 'Keep it down.'],
      topics: [
        { name: 'the stew', why: ['Mutton, barley, what the garden gives. Same pot forty years.', 'Eat it hot or don\'t eat it.'] },
        { name: 'the cellar', why: ['Cool and dry. Ale keeps if you leave it be.'] },
      ],
      says: {
        greet: ['{them}.', 'Mm. {them}.'],
        greetStranger: ['Stew\'s on the fire. Sit.', 'Hungry? Sit down.'],
        wellGood: ['Pot\'s full.'],
        wellLow: ['Back aches. Cellar steps.'],
        farewell: ['Mm.', 'Go on, then.'],
        thanked: ['Eat it while it\'s hot.'],
        dontKnow: ['Ask Tamsin. She knows.', 'Don\'t know. Don\'t ask me.'],
        notFollowing: ['What?'],
        sawIt: ['Saw it. Didn\'t like it.'],
        toldBy: ['{who} said so. Who knows.'],
        heard: ['Huh.', 'Doesn\'t surprise me.'],
        musing: ['Onions are dear.', 'Cat\'s been in the larder again.'],
        working: ['Stir, stir.', 'Mind the pot.'],
        tired: ['Too old for those cellar steps.'],
        afraid: ['Get behind the bar.'],
        sour: ['Leave me be.'],
        rain: ['Cellar\'ll be damp again.'],
        seeFriend: ['Mm. {them}.'],
      },
    },
  },
  // Aldo, an orphan off a wrecked coaster, taken in by Tamsin at twelve: eighteen now, eager, quick on his feet and
  // clumsy with his hands, full of the sailors' tales he hears at the tables and sure he will see the world one day.
  {
    id: 'aldo', name: 'Aldo', known: 'the potboy', tags: ['potboy', 'inn-staff', 'man', 'young', 'adult'], day: 'potboy', home: INN,
    traits: { openness: 0.82, conscientiousness: 0.32, extraversion: 0.7, agreeableness: 0.75, neuroticism: 0.4 },
    knows: [
      knows('tamsin', ['household', 'mistress'], 0.8, 0.7, 0.6, 1),
      knows('corwin', ['household'], 0.45, 0.5, 0.5, 1),
    ],
    voice: {
      pitch: 'high', pace: 'quick',
      manner: 'eager and breathless, full of sailors\' tales, apologises too much, wants to hear about far places',
      sayings: ['Sorry! Sorry, coming!', 'One day I\'ll go and see it.'],
      topics: [
        { name: 'far places', why: ['Sailors say past the cliffs the sea goes on forever.', 'I was born on a boat, they say. Can\'t remember it.'] },
        { name: 'the inn', why: ['Tamsin took me in when I had nothing. I owe her everything.'] },
      ],
      says: {
        greet: ['{them}! Ale? I\'ll bring it!', 'Hello, {them}!'],
        greetStranger: ['Where are you from? Far? How far?', 'Hello! Sit anywhere, I\'ll fetch Tamsin!'],
        wellGood: ['Only broke one mug today!', 'Good! Busy!'],
        wellLow: ['Corwin shouted at me again.', 'Dropped a whole tray. Don\'t tell Tamsin.'],
        askBack: ['Have you been to the sea beyond the cliffs?'],
        farewell: ['Come back soon!', 'Safe roads!'],
        thanked: ['Oh! It\'s nothing, really.'],
        dontKnow: ['I don\'t know. I can ask Tamsin!', 'Nobody tells me anything.'],
        notFollowing: ['Sorry, what? It\'s noisy.'],
        sawIt: ['I saw it! I really did!'],
        toldBy: ['{who} told me! True as anything.'],
        heard: ['No! Really?', 'Wait till I tell the others!'],
        musing: ['I wonder what\'s past the passes.', 'One day I\'ll sail.'],
        agree: ['Yes! Exactly!'],
        working: ['Mugs, mugs, mugs...', 'Coming through!'],
        tired: ['Every mug in the basin, I\'ve carried today.'],
        afraid: ['What was that? Tamsin?'],
        cheerful: ['A sailor gave me a shell from the far south!'],
        rain: ['Everyone comes in when it rains. More mugs.'],
        seeFriend: ['{them}! Wait, I\'ve got a story for you!'],
      },
    },
  },
];

/** Their looks (src/setting/classic/looks.ts form). */
export const innLooks: Readonly<Record<string, PersonLook>> = {
  // A woman in her forties in a dark green gown, her red-brown hair braided up out of the way.
  tamsin: {
    sex: 'woman', age: 44, height: 1.65, muscle: 0.45, weight: 0.55, skin: '#d6a98a', eyes: '#4a3424',
    hair: 'hair-braid-bun', hairColor: '#7a3b22', beard: 'none', stubble: 0,
    wear: [{ garment: 'briefs' }, { garment: 'bra' }, { garment: 'square-neck-gown', color: '#3f5a3a' }, { garment: 'medieval-boots', color: '#3a2a1c' }],
    vary: { years: 1, colors: 0.15 },
  },
  // A heavy, grey, bearded man in his fifties in a stained linen tunic and a leather jerkin, sleeves for the pot.
  corwin: {
    sex: 'man', age: 56, height: 1.76, muscle: 0.6, weight: 0.8, skin: '#c99a7c', eyes: '#6a7378',
    hair: 'hair-short03', hairColor: '#5c5752', beard: 'short', stubble: 0.6,
    wear: [{ garment: 'briefs' }, { garment: 'med-tunic', color: '#b8ac90' }, { garment: 'wool-pants', color: '#4a3626' }, { garment: 'med-jerkin', color: '#55402c' }, { garment: 'med-belt', color: '#2b1d12' }, { garment: 'cloth-shoes', color: '#3a2a1c' }],
    vary: { years: 2, colors: 0.15 },
  },
  // A lanky young man, sea-tanned, his black hair a mess, in a faded blue tunic too short in the sleeves.
  aldo: {
    sex: 'man', age: 18, height: 1.8, muscle: 0.4, weight: 0.25, skin: '#a87653', eyes: '#2e2420',
    hair: 'hair-shaggy', hairColor: '#1e1a17', beard: 'none', stubble: 0.1,
    wear: [{ garment: 'briefs' }, { garment: 'viking-tunic', color: '#6f8aa3' }, { garment: 'viking-pants', color: '#8f8571' }, { garment: 'med-belt', color: '#6a4a2c' }, { garment: 'cloth-shoes', color: '#4a3626' }],
    vary: { years: 0, colors: 0.2 },
  },
};
