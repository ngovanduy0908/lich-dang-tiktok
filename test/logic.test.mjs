import test from 'node:test';
import assert from 'node:assert/strict';
import { autoSchedule, toMs, dayOf, timeOf } from '../lib/time.mjs';
import { makeCaption, parseTags } from '../lib/caption.mjs';
import { PRODUCTS } from '../lib/seed.mjs';

test('xếp lịch bỏ qua giờ đã qua và khung đã có bài', () => {
  const r = autoSchedule({ posts: [1, 2, 3].map((id) => ({ id, channel_id: 1 })), slotsByChannel: new Map([[1, ['19:00', '11:00']]]),
    taken: [{ channel_id: 1, scheduled_at: toMs('2027-01-01', '19:00') }], startDay: '2027-01-01', now: toMs('2027-01-01', '12:00') });
  assert.deepEqual([...r.values()].map((m) => dayOf(m) + ' ' + timeOf(m)), ['2027-01-02 11:00', '2027-01-02 19:00', '2027-01-03 11:00']);
});
test('hai kênh không chiếm khung giờ của nhau', () => {
  const r = autoSchedule({ posts: [{ id: 1, channel_id: 1 }, { id: 2, channel_id: 2 }], slotsByChannel: new Map([[1, ['10:00']], [2, ['10:00']]]), taken: [], startDay: '2027-01-01', now: 0 });
  assert.equal(r.get(1), r.get(2));
});
test('caption không trùng nhau cho tới khi hết tổ hợp', () => {
  for (const p of PRODUCTS) {
    const used = [], n = p.hooks.split('\n').length * p.ctas.split('\n').length;
    for (let i = 0; i < n; i++) used.push(makeCaption(p, used));
    assert.equal(new Set(used.map((u) => u.split('\n')[0])).size, n, p.name);
    assert.ok(used.every((u) => u.length < 2200 && u.match(/#/g).length === 5));
  }
});
test('hashtag được chuẩn hóa và bỏ trùng', () => assert.deepEqual(parseTags('#a, b  ##A c'), ['#a', '#b', '#c']));
