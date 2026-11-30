/**
 * The land's hand-made people (plan A13: 40 to 60 of them in the end, each with their own writing). Phase 2 has
 * the first two: Brannoc, the start town's smith, and his daughter Wenna, who live in the smithy by the road out.
 *
 * Brannoc is a steady, quiet man who does his work well and says little; he frets more than he shows, above all for
 * his girl, who is all the family he has left. Wenna is the opposite: curious, open-handed and talkative, at home at
 * the market and the well, and impatient with the forge's smoke.
 */
import type { InhabitantDef } from '../contract';

export const inhabitants: readonly InhabitantDef[] = [
  {
    id: 'brannoc', name: 'Brannoc', known: 'the smith', home: { town: 'town:start', building: 'smithy' }, tags: ['smith', 'adult', 'man'], day: 'smith',
    traits: { openness: 0.35, conscientiousness: 0.82, extraversion: 0.28, agreeableness: 0.55, neuroticism: 0.5 },
    knows: [{ other: 'wenna', ties: ['daughter', 'kin', 'household'], liking: 0.9, trust: 0.75, respect: 0.5, familiarity: 1 }],
  },
  {
    id: 'wenna', name: 'Wenna', known: "the smith's girl", home: { town: 'town:start', building: 'smithy' }, tags: ['adult', 'woman', 'young'], day: 'household',
    traits: { openness: 0.78, conscientiousness: 0.45, extraversion: 0.72, agreeableness: 0.66, neuroticism: 0.32 },
    knows: [{ other: 'brannoc', ties: ['father', 'kin', 'household'], liking: 0.8, trust: 0.85, respect: 0.7, familiarity: 1 }],
  },
];
