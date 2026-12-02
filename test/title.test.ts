import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayOf, drawTitle, shuffled, titleSeed } from '../src/app/title/draw';
import { PEOPLES, TIDINGS } from '../src/app/title/lines';
import { WEATHER_KINDS } from '../src/world/weather';

test('title: the same day and counter draw the same title, others differ', () => {
  const a = drawTitle(titleSeed('2026-10-25', 3)), b = drawTitle(titleSeed('2026-10-25', 3));
  assert.deepEqual(a, b);
  const many = Array.from({ length: 40 }, (_, i) => drawTitle(titleSeed('2026-10-25', i)));
  assert.ok(new Set(many.map((d) => d.still)).size === 3, 'all three stills come up');
  assert.ok(new Set(many.map((d) => d.weather)).size >= 3, 'the weather varies');
  for (const d of many) {
    assert.ok(d.hour >= 6 && d.hour <= 19, `hour ${d.hour}`);
    assert.ok((WEATHER_KINDS as readonly string[]).includes(d.weather));
    // Storms have their own still; a clear dawn never shows the storm picture.
    assert.equal(d.still === 'storm', d.weather === 'storm' || d.weather === 'rain');
  }
});

test('title: day strings and shuffles', () => {
  assert.equal(dayOf(new Date(2026, 0, 5)), '2026-01-05');
  const s = shuffled(TIDINGS, 7);
  assert.deepEqual([...s].sort(), [...TIDINGS].sort());
  assert.deepEqual(s, shuffled(TIDINGS, 7));
  assert.notDeepEqual(s, shuffled(TIDINGS, 8));
});

test('title: the peoples on the card', () => {
  assert.deepEqual(PEOPLES.map((p) => p.id), ['humans', 'dwarves', 'halflings', 'elves']);
});
