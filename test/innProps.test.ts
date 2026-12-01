import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodePack } from '@futuremagic/props';
import { Catalogue } from '@futuremagic/things';
import { INN_KINDS, INN_PROPS, innModels } from '../src/setting/classic/innProps';
import { homes } from '../src/setting/classic/homes';

const pack = decodePack(new Uint8Array(readFileSync('public/props/inn.fmpk')));

test('inn props: every prop has its model, and every model in the pack is a prop', () => {
  const models = innModels();
  for (const m of models) assert.ok(pack.has(m), `${m} is not in public/props/inn.fmpk (npm run props -- inn)`);
  for (const m of pack.keys()) assert.ok(models.includes(m), `${m} is packed but no prop draws it`);
});

test('inn props: each size is its model\'s size (times its scale), to 2 cm (w across, d deep, h up)', () => {
  const catalogue = new Catalogue([...homes.kinds.map((k) => k.kind), ...INN_KINDS]); // also checks every tag a rule names exists
  for (const p of INN_PROPS) {
    const size = catalogue.kind(p.kind.id).size!;
    for (const m of typeof p.model === 'string' ? [p.model] : Object.values(p.model.by)) {
      const { min, max } = pack.get(m)!;
      const k0 = p.scale ?? 1, got = { w: (max[0] - min[0]) * k0, d: (max[2] - min[2]) * k0, h: (max[1] - min[1]) * k0 };
      for (const k of ['w', 'd', 'h'] as const) assert.ok(Math.abs(got[k] - size[k]) < 0.02, `${p.kind.id} (${m}) ${k}: ${size[k]} in the catalogue, ${got[k].toFixed(3)} m modelled`);
    }
  }
});

test('inn props: people and furniture keep their real size (only rooms are scaled)', () => {
  const h = (id: string) => INN_PROPS.find((p) => p.kind.id === id)!.kind.size!.h;
  const within = (id: string, lo: number, hi: number, what: string) => assert.ok(h(id) >= lo && h(id) <= hi, `${id}: ${what} ${h(id)} m, real is ${lo}..${hi}`);
  within('bar', 1.0, 1.1, 'counter top');
  within('long-table', 0.72, 0.78, 'table top');
  within('bench', 0.42, 0.48, 'seat');
  within('tap-stool', 0.42, 0.48, 'seat');
  within('bar-stool', 0.7, 0.8, 'seat');
  within('mug', 0.1, 0.14, 'mug');
  // What stands on a surface fits on it.
  for (const p of INN_PROPS) for (const s of p.kind.surfaces ?? []) assert.ok(s.height <= p.kind.size!.h + 1e-9, `${p.kind.id}: a surface above its top`);
});
