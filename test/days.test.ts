import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAYS, kept } from '../src/people/day';

test('every kind of day is a set of habits round the clock, in order, each hour liked 0..1', () => {
  for (const [kind, habits] of Object.entries(DAYS)) {
    for (const act of ['sleep', 'work', 'chores', 'eat', 'inn', 'market', 'rest']) assert.ok(habits[act], `${kind}: no ${act}`);
    for (const [act, h] of Object.entries(habits)) {
      h.hours.forEach(([x, y], i) => {
        assert.ok(x >= 0 && x <= 24 && y >= 0 && y <= 1, `${kind}.${act}: [${x}, ${y}]`);
        if (i) assert.ok(x > h.hours[i - 1][0], `${kind}.${act}: hours out of order at ${x}`);
      });
    }
  }
});

test('a person keeping their day later moves every hour of it round the clock, and keeping it on time changes nothing', () => {
  assert.equal(kept(DAYS.baker, 0), DAYS.baker);
  const late = kept(DAYS.baker, 90);
  for (const act of Object.keys(DAYS.baker)) {
    assert.equal(late[act].hours.length, DAYS.baker[act].hours.length);
    late[act].hours.forEach(([x], i) => { if (i) assert.ok(x > late[act].hours[i - 1][0], `${act}: out of order`); });
  }
  assert.ok(late.sleep.hours.some(([x, y]) => Math.abs(x - 5) < 1e-9 && y < 0.1), 'the baker is up by five, not half past three');
});
