/**
 * A person's look (src/setting/classic/looks.ts) as an Actors character: body, face, hair and clothes, the fine
 * detail drawn from the person's seed (the face's shape, a year or two, a shade of each colour) so the same person
 * looks the same in every game of one world.
 */
import { Rng, clamp, hexToRgb, rgbToHex } from '@futuremagic/core';
import type { CharacterPatch } from '@actors/generator';
import type { PersonLook } from '../../setting/classic/looks';
import { LIVING, faceShape } from '../living';

/** `look` for the person of `seed`. */
export function lookPatch(look: PersonLook, seed: number): CharacterPatch {
  const r = new Rng(seed);
  const shade = (c: string): string => {
    const k = 1 + r.range(-look.vary.colors, look.vary.colors) * 0.5;
    const [cr, cg, cb] = hexToRgb(parseInt(c.slice(1), 16)).map((v) => clamp(v * k, 0, 1));
    return `#${rgbToHex(cr, cg, cb).toString(16).padStart(6, '0')}`;
  };
  const colors: Record<string, string> = {};
  for (const w of look.wear) if (w.color) colors[w.garment] = shade(w.color);
  return {
    race: 'human', race2: null, raceMix: 0, raceSize: 0.5,
    body: {
      gender: look.sex === 'man' ? 1 : 0,
      ageYears: Math.max(18, look.age + r.range(-look.vary.years, look.vary.years)),
      muscle: look.muscle, weight: look.weight,
      // Actors' height slider: about 1.5 m (0) to 1.95 m (1) for a man, a little less for a woman.
      height: clamp((look.height - (look.sex === 'man' ? 1.6 : 1.5)) / 0.4, 0, 1),
    },
    skinColor: look.skin, eyeColor: look.eyes,
    hair: look.hair, hairColor: look.hairColor, beard: look.beard, stubble: look.stubble,
    outfit: look.wear.map((w) => w.garment), garmentColors: colors,
    anatomy: false, animation: null, seed: r.float(),
    ...LIVING, shape: faceShape(r, 0.4),
  } as CharacterPatch;
}
