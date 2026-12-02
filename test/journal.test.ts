import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Journal, JOURNAL_KEPT, journalWhen } from '../src/game/journal';
import { noticeText, searchLine } from '../src/game/lookAround';
import { hintOf, hintsLeft } from '../src/input/taught';
import { DEFAULT_BINDINGS, bind } from '../src/input/controls';
import { placeLabels } from '../src/app/mapLabels';

test('journal: people met once, the same words once, newest first, kept in a save', () => {
  const j = new Journal();
  assert.ok(j.write({ kind: 'met', who: 'Marian', text: 'Met by the market', t: 500 }));
  assert.ok(!j.write({ kind: 'met', who: 'Marian', text: 'Met by the inn', t: 600 }), 'met once');
  assert.ok(j.write({ kind: 'heard', who: 'Corwin', about: 'Has anyone lost anything?', text: 'Ask Tamsin. She knows.', t: 610 }));
  assert.ok(!j.write({ kind: 'heard', who: 'Corwin', text: 'Ask Tamsin. She knows.', t: 620 }), 'the same words once');
  assert.ok(j.write({ kind: 'heard', who: 'Corwin', text: 'Stew is on.', t: 630 }));
  assert.deepEqual(j.of('heard').map((e) => e.text), ['Stew is on.', 'Ask Tamsin. She knows.']);
  assert.equal(j.unseen, 3);
  j.read();
  assert.equal(j.unseen, 0);
  const again = new Journal(JSON.parse(JSON.stringify(j.asSaved())));
  assert.deepEqual(again.entries, j.entries);
  assert.equal(again.unseen, 0);
  // A damaged save gives an empty journal, never a broken one.
  assert.equal(new Journal({ entries: [{ kind: 'x', text: 1 }], seen: 'a' }).entries.length, 0);
  assert.equal(new Journal(null).entries.length, 0);
});

test('journal: when full, what was heard goes first; people met stay', () => {
  const j = new Journal();
  j.write({ kind: 'met', who: 'Ada', text: 'Met', t: 0 });
  for (let i = 0; i < JOURNAL_KEPT + 5; i++) j.write({ kind: 'heard', who: 'B', text: `line ${i}`, t: i });
  assert.equal(j.entries.length, JOURNAL_KEPT);
  assert.equal(j.of('met').length, 1);
  assert.equal(j.of('heard')[0].text, `line ${JOURNAL_KEPT + 4}`);
});

test('journal: the time of day in words', () => {
  assert.equal(journalWhen(8 * 60), 'Day 1, morning');
  assert.equal(journalWhen(1440 + 19 * 60), 'Day 2, evening');
  assert.equal(journalWhen(2 * 60), 'Day 1, night');
});

test('search: always a line, notices read in their own words', () => {
  assert.match(searchLine(null), /nothing here/);
  assert.match(searchLine({ kind: 'fixture', what: 'stall' }), /^A market stall\./);
  assert.match(searchLine({ kind: 'fixture', what: 'crane' }), /^The quay crane\. Nothing here is yours/);
  assert.match(searchLine({ kind: 'thing', what: 'long-table', owner: 'Corwin' }), /^A long table, Corwin's\./);
  assert.equal(searchLine({ kind: 'thing', what: 'stall', owner: 'Beatrix' }), "Beatrix's market stall. Its goods are for sale, not for the taking.");
  assert.match(searchLine({ kind: 'dropped', what: 'pipe' }), /^A clay pipe lies here/);
  assert.match(searchLine({ kind: 'board', notices: [] }), /bare/);
  const lost = { author: 'Marian', lost: 'coins' };
  assert.equal(noticeText(lost), 'Lost: purse of coins. Whoever finds it, bring it to Marian.');
  assert.equal(noticeText({ author: 'Brannoc', lost: null }), 'Hands wanted. Ask Brannoc.');
  assert.ok(searchLine({ kind: 'board', notices: [lost] }).includes(noticeText(lost)));
});

test('keys taught: by the keys bound now, gone once used', () => {
  const all = hintsLeft(DEFAULT_BINDINGS, new Set());
  assert.deepEqual(all.find((h) => h.id === 'move')?.keys, ['W', 'A', 'S', 'D']);
  assert.deepEqual(all.find((h) => h.id === 'talk')?.keys, ['T']);
  assert.equal(hintOf(DEFAULT_BINDINGS, 'KeyJ'), 'journal');
  assert.equal(hintOf(DEFAULT_BINDINGS, 'Enter'), 'say');
  assert.equal(hintOf(DEFAULT_BINDINGS, 'KeyZ'), null);
  const rebound = bind(DEFAULT_BINDINGS, 'talk', 0, 'KeyY');
  assert.deepEqual(hintsLeft(rebound, new Set()).find((h) => h.id === 'talk')?.keys, ['Y']);
  assert.equal(hintOf(rebound, 'KeyY'), 'talk');
  assert.ok(!hintsLeft(DEFAULT_BINDINGS, new Set(['talk', 'move'])).some((h) => h.id === 'talk' || h.id === 'move'));
});

test('map names: none over another, none over a mark, the first asked win', () => {
  const ask = (text: string, x: number, y: number) => ({ text, x, y, r: 4, w: 80, h: 15 });
  // Three marks close together: each name finds its own side, or is left out.
  const asks = [ask('Corwin\'s inn', 200, 200), ask('Brannoc\'s smithy', 206, 204), ask('Marian\'s house', 203, 198), ask('Far', 400, 400)];
  const marks = asks.map((a) => [a.x, a.y, a.r] as const);
  const put = placeLabels(asks, marks, 640);
  assert.equal(put[0].ask, 0, 'the first asked is written');
  assert.ok(put.some((p) => p.ask === 3));
  const boxes = put.map((p) => [p.x, p.y - 12, p.x + 80, p.y + 4]);
  for (let i = 0; i < boxes.length; i++) for (let k = i + 1; k < boxes.length; k++) {
    const [a, b] = [boxes[i], boxes[k]];
    assert.ok(!(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]), `${put[i].text} over ${put[k].text}`);
  }
  for (const p of put) for (const [x, y, r] of marks) assert.ok(!(p.x - 1 < x + r && x - r < p.x + 81 && p.y - 12 < y + r && y - r < p.y + 3.75), `${p.text} over a mark`);
  // At the sheet's edge: written on the other side.
  assert.equal(placeLabels([ask('Edge', 636, 10)], [], 640)[0]?.x, 636 - 8 - 80);
});
