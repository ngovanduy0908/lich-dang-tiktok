import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { PRODUCTS, OLD } from '../lib/seed.mjs';
import { makeCaption } from '../lib/caption.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const muse = PRODUCTS.find((p) => p.kind === 'music');
test('caption thả dáng không lặp, không nhắc bán hàng, đủ 5 hashtag', () => {
  const used = [];
  for (let i = 0; i < 40; i++) { const c = makeCaption(muse, used); assert.equal(c.match(/#/g).length, 5); assert.doesNotMatch(c, /đồ hay|mua|giỏ hàng/); used.push(c); }
  assert.equal(new Set(used.map((c) => c.split('\n')[0])).size, 40);
});
test('nâng cấp mẫu cũ, giữ ô người dùng đã sửa', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mau-')), f = path.join(dir, 'a.db'); let db = openDb(f);
  const get = () => db.prepare(`SELECT * FROM products WHERE kind='music'`).get(), old = (k) => OLD.find((o) => o.kind === 'music' && o.field === k).text;
  db.prepare(`UPDATE products SET ctas=?,fixed_tags=?,hooks='Câu của tôi' WHERE kind='music'`).run(old('ctas').replace(/\n/g, '\r\n'), old('fixed_tags')); db.close();
  db = openDb(f); assert.equal(get().ctas, muse.ctas); assert.equal(get().fixed_tags, muse.fixed_tags); assert.equal(get().hooks, 'Câu của tôi');
  db.close(); fs.rmSync(dir, { recursive: true, force: true });
});
