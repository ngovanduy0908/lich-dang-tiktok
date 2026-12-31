import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fakeZernio } from './fake-zernio.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lich-')), z = await fakeZernio();
Object.assign(process.env, { DATA_DIR: dir, PORT: '4399', ZERNIO_BASE: z.url, NO_OPEN: '1', SYNC_MS: '200', PYTHON: process.execPath, NGHE_SCRIPT: path.join(import.meta.dirname, 'fake-nghe.mjs') });
const { server } = await import('../server.mjs');
const U = 'http://127.0.0.1:4399', H = { 'X-Lich': '1' };
const post = async (p, b = {}) => { const r = await fetch(U + p, { method: 'POST', headers: H, body: JSON.stringify(b) }); return { code: r.status, ...(await r.json()) }; };
const state = async () => (await fetch(U + '/api/state')).json();
const idle = async () => { for (let i = 0; i < 200; i++) { const s = await state(); if (!s.sending) return s; await new Promise((r) => setTimeout(r, 25)); } throw new Error('treo'); };
const clip = (n) => { const f = path.join(dir, n + '.mp4'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=d=4:s=90x160:r=5,hue=h=${n * 40}`, f]); return new Blob([fs.readFileSync(f)]); };
const put = async (blob, q) => { const r = await fetch(`${U}/api/upload?` + new URLSearchParams(q), { method: 'PUT', headers: H, body: blob }); return { code: r.status, ...(await r.json()) }; };
const opts = { consent: true, options: { commercial: 'none', comment: true } };
test.after(() => { server.close(); server.closeAllConnections(); z.srv.close(); z.srv.closeAllConnections(); });

test('toàn bộ luồng', async (t) => {
  await t.test('website khác không gọi được', async () => {
    assert.equal((await fetch(U + '/api/posts/delete', { method: 'POST', body: '{}' })).status, 403);
  });
  await t.test('chỉ mở link TikTok và Zernio ra trình duyệt', async () => {
    assert.equal((await post('/api/open', { url: 'https://www.tiktok.com/tiktokstudio/upload' })).code, 200);
    for (const url of ['https://xautiktok.com', 'http://tiktok.com', 'file:///C:/x.exe', 'calc']) assert.equal((await post('/api/open', { url })).code, 400);
  });
  const clips = [1, 2, 3, 4, 5].map(clip);
  await t.test('nhận video, tự điền caption, bỏ video trùng', async () => {
    for (const [i, b] of clips.entries()) assert.equal((await put(b, { name: `${i}.mp4`, channels: i % 2 ? 2 : 1, ord: i + 1 })).created, 1);
    assert.equal((await put(clips[0], { name: 'x.mp4', channels: 1 })).duplicate, true);
    assert.match((await put(new Blob(['abc']), { name: 'x.mp4', channels: 1 })).error, /hỏng/);
    let s; do { await new Promise((r) => setTimeout(r, 50)); s = await state(); } while (s.posts.some((p) => p.auto));
    const names = s.posts.map((p) => s.products.find((x) => x.id === p.product_id).name);
    assert.deepEqual(names, ['Máy chà gót chân', 'Nhảy, thả dáng', 'Video khác', 'Cân heo hồng', 'Video khác']);
    assert.match(s.posts[0].caption, /^Đố bạn đây là gót chân/); assert.match(s.posts[4].error, /không nghe được/);
    assert.equal(new Set(s.posts.map((p) => p.caption)).size, 5); assert.ok(s.posts.every((p) => p.caption.includes('#')));
  });
  const ids = (await state()).posts.map((p) => p.id), tomorrow = new Date(Date.now() + 31 * 3600e3).toISOString().slice(0, 10);
  await t.test('xếp lịch rồi gửi đúng giờ, đúng kênh, đúng caption', async () => {
    assert.equal((await post('/api/key', { key: 'sai' })).code, 502);
    assert.equal((await post('/api/key', { key: 'sk_test' })).accounts.length, 2);
    for (const c of (await state()).channels) await post('/api/channels/save', { ...c, account_id: 'a' + c.id, username: 'k' + c.id });
    assert.equal((await post('/api/posts/autoschedule', { ids, startDay: tomorrow })).count, 5);
    assert.equal((await post('/api/posts/send', { ids })).code, 400);
    assert.equal((await post('/api/posts/send', { ids: ids.slice(0, 2), ...opts })).queued, 2);
    const s = await idle();
    for (const p of s.posts.slice(0, 2)) {
      assert.equal(p.status, 'scheduled');
      const sent = [...z.posts.values()].find((x) => x.body.content === p.caption).body;
      assert.equal(Date.parse(sent.scheduledFor), p.scheduled_at); assert.equal(sent.platforms[0].accountId, 'a' + p.channel_id);
    }
    assert.ok(z.bytes > 0);
  });
  await t.test('mất mạng giữa chừng, gửi lại không tạo bài đôi', async () => {
    z.dropNext = true; const before = z.posts.size;
    await post('/api/posts/send', { ids: [ids[2]], ...opts });
    assert.equal((await idle()).posts[2].status, 'unknown'); assert.equal(z.posts.size, before + 1);
    await post('/api/posts/send', { ids: [ids[2]], ...opts });
    assert.equal((await idle()).posts[2].status, 'scheduled'); assert.equal(z.posts.size, before + 1);
  });
  await t.test('Zernio từ chối thì báo lỗi và sửa gửi lại được', async () => {
    z.rejectNext = true; await post('/api/posts/send', { ids: [ids[3]], ...opts });
    assert.match((await idle()).posts[3].error, /Sai noi dung/);
    await post('/api/posts/send', { ids: [ids[3]], ...opts }); assert.equal((await idle()).posts[3].status, 'scheduled');
  });
  await t.test('đổi giờ bài đã hẹn, chặn giờ sai và giờ trùng', async () => {
    const at = (await state()).posts[0].scheduled_at, go = (ms) => post('/api/posts/reschedule', { id: ids[0], scheduled_at: ms }), n = z.posts.size;
    for (const ms of [Date.now() - 1000, Date.now() + 60e3, 'x']) assert.equal((await go(ms)).code, 400);
    assert.equal((await go((await state()).posts[2].scheduled_at)).code, 409);
    assert.equal((await go(at + 3600e3)).code, 200);
    const caption = (await state()).posts[0].caption, remote = () => Date.parse([...z.posts.values()].find((x) => x.body.content === caption).scheduledFor);
    assert.equal((await state()).posts[0].scheduled_at, at + 3600e3); assert.equal(remote(), at + 3600e3);
    z.dropNext = true; assert.equal((await go(at + 7200e3)).code, 200); assert.equal((await state()).posts[0].scheduled_at, remote());
    assert.equal(z.posts.size, n); assert.equal((await post('/api/posts/reschedule', { id: ids[4], scheduled_at: at })).code, 409);
  });
  await t.test('sửa caption bài đã hẹn, giữ nguyên video và giờ', async () => {
    const p0 = (await state()).posts[0], n = z.posts.size, up = z.uploads, go = (caption) => post('/api/posts/recaption', { id: ids[0], caption });
    const cap = async () => (await state()).posts[0].caption, remote = [...z.posts.values()].find((x) => x.content === p0.caption);
    for (const c of ['', '   ', null, 'a'.repeat(2201)]) assert.equal((await go(c)).code, 400);
    assert.equal(await cap(), p0.caption);
    assert.equal((await go('Mới 💃\n#a')).code, 200); assert.equal(await cap(), 'Mới 💃\n#a'); assert.equal(remote.content, 'Mới 💃\n#a');
    z.dropNext = true; assert.equal((await go('Đã tới nơi')).code, 200); assert.equal(await cap(), 'Đã tới nơi');
    z.lostNext = true; assert.equal((await go('Chưa tới nơi')).code, 502); assert.equal(await cap(), 'Đã tới nơi'); assert.equal(remote.content, 'Đã tới nơi');
    assert.equal(Date.parse(remote.scheduledFor), p0.scheduled_at); assert.equal((await state()).posts[0].scheduled_at, p0.scheduled_at);
    assert.equal(z.posts.size, n); assert.equal(z.uploads, up); assert.equal((await post('/api/posts/recaption', { id: ids[4], caption: 'x' })).code, 409);
  });
  await t.test('bài đã hẹn không sửa/xóa được, hủy lịch thì được', async () => {
    assert.equal((await post('/api/posts/update', { ids: [ids[0]], caption: 'x' })).code, 409);
    assert.equal((await post('/api/posts/delete', { ids: [ids[0]] })).code, 409);
    const n = z.posts.size; await post('/api/posts/recall', { ids: [ids[0]] });
    assert.equal(z.posts.size, n - 1); assert.equal((await state()).posts[0].status, 'draft');
  });
  await t.test('đổi kênh bài đã hẹn, không bao giờ để bài nằm ở hai kênh', async () => {
    const at = async (i) => (await state()).posts[i], p = await at(1), n = z.posts.size, up = z.uploads;
    const go = (o) => post('/api/posts/rechannel', { id: ids[1], ...o }), rem = () => [...z.posts.values()].find((x) => x.content === p.caption);
    assert.equal(p.channel_id, 2); assert.equal((await go({ channel_id: 1 })).code, 400); assert.equal((await go({ channel_id: 2, ...opts })).code, 400); assert.equal((await go({ channel_id: 99, ...opts })).code, 404);
    assert.equal((await at(1)).channel_id, 2);
    const r = await go({ channel_id: 1, ...opts }); assert.equal(r.code, 200); assert.equal(r.scheduled, true);
    assert.deepEqual(rem().platforms.map((x) => x.accountId), ['a1']); assert.equal(Date.parse(rem().scheduledFor), p.scheduled_at); assert.equal(rem().options.commercialContentType, opts.options.commercial);
    assert.deepEqual([(await at(1)).channel_id, (await at(1)).status, (await at(1)).scheduled_at], [1, 'scheduled', p.scheduled_at]); assert.equal(z.posts.size, n); assert.equal(z.uploads, up);
    z.lostNext = true; assert.equal((await go({ channel_id: 2, ...opts })).code, 502); assert.equal((await at(1)).channel_id, 1);
    z.dropNext = true; assert.equal((await go({ channel_id: 2, ...opts })).code, 200); assert.equal((await at(1)).channel_id, 2);
    z.mergeNext = true; assert.equal((await go({ channel_id: 1, ...opts })).scheduled, false); assert.equal(z.posts.size, n - 1); assert.deepEqual([(await at(1)).channel_id, (await at(1)).status], [1, 'draft']);
    await post('/api/posts/send', { ids: [ids[1]], ...opts }); assert.equal((await idle()).posts[1].status, 'scheduled');
    await post('/api/channels/save', { name: 'Chưa nối', color: '#111111', slots: ['09:00'] }); const c3 = (await state()).channels.at(-1).id;
    assert.equal((await go({ channel_id: c3, ...opts })).code, 400); assert.equal(z.posts.size, n);
    assert.equal((await go({ channel_id: c3, unschedule: true })).scheduled, false);
    const e = await at(1); assert.deepEqual([e.channel_id, e.status, e.scheduled_at], [c3, 'draft', p.scheduled_at]); assert.equal(z.posts.size, n - 1);
  });
  await t.test('cập nhật bài đã đăng và bài lỗi', async () => {
    const [a, b] = [...z.posts.values()]; Object.assign(a.platforms[0], { status: 'published', platformPostUrl: 'https://www.tiktok.com/x' }); Object.assign(b.platforms[0], { status: 'failed', error: 'loi' });
    await post('/api/sync'); const st = (await state()).posts.map((p) => p.status);
    assert.ok(st.includes('published') && st.includes('rejected'));
  });
  await t.test('tới giờ thì tự cập nhật, một bài lỗi không chặn bài khác', async () => {
    const db = new DatabaseSync(path.join(dir, 'lich.db')), v = db.prepare('SELECT id FROM videos LIMIT 1').get().id;
    z.posts.set('ok1', { id: 'ok1', platforms: [{ status: 'published', platformPostUrl: 'https://www.tiktok.com/y' }] }); z.posts.set('hong', { id: 'hong', broken: true });
    const add = db.prepare(`INSERT INTO posts(video_id,channel_id,ord,status,remote_id,scheduled_at) VALUES(?,1,?,'scheduled',?,?)`);
    const bad = Number(add.run(v, 98, 'hong', Date.now() - 1000).lastInsertRowid), good = Number(add.run(v, 99, 'ok1', Date.now() - 1000).lastInsertRowid);
    let s; for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 50)); s = await state(); if (s.posts.find((p) => p.id === good).status === 'published') break; }
    assert.equal(s.posts.find((p) => p.id === good).status, 'published');
    assert.match(s.posts.find((p) => p.id === bad).error, /Chưa hỏi được kết quả/);
    db.exec(`DELETE FROM posts WHERE id IN (${bad},${good})`); db.close();
  });
  await t.test('hẹn tay: xuất video đánh số kèm caption', async () => {
    const r = await post('/api/export', { channel_id: 1 }); assert.ok(r.count >= 1);
    assert.equal(fs.readdirSync(r.dir).length, r.count * 2);
    await post('/api/posts/manual', { ids: [ids[4]] }); assert.equal((await state()).posts[4].status, 'manual');
    assert.equal((await post('/api/posts/delete', { ids: [ids[4]] })).code, 200);
  });
});
