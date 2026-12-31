import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { openDb } from './lib/db.mjs';
import { Zernio } from './lib/zernio.mjs';
import { Listener, detect } from './lib/nhan.mjs';
import { makeCaption } from './lib/caption.mjs';
import { autoSchedule, dayOf, timeOf } from './lib/time.mjs';

const exec0 = promisify(execFile);
const run = (cmd, args) => exec0(cmd, args, { windowsHide: true }); // không nháy cửa sổ đen khi chạy dưới dạng app
const ROOT = import.meta.dirname;
const DATA = process.env.DATA_DIR ?? path.join(ROOT, 'data');
const PORT = Number(process.env.PORT ?? 4321);
const VIDEOS = path.join(DATA, 'videos'), THUMBS = path.join(DATA, 'thumbs');
for (const d of [VIDEOS, THUMBS]) fs.mkdirSync(d, { recursive: true });

const db = openDb(path.join(DATA, 'lich.db'));
const all = (sql, ...a) => db.prepare(sql).all(...a);
const one = (sql, ...a) => db.prepare(sql).get(...a);
const exec = (sql, ...a) => db.prepare(sql).run(...a);
const setting = (k) => one('SELECT v FROM settings WHERE k=?', k)?.v ?? '';
const setSetting = (k, v) => exec('INSERT INTO settings VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, v);
const zernio = new Zernio(() => setting('zernio_key'));

class Bad extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const need = (row, m) => { if (!row) throw new Bad(m, 404); return row; };
const EDITABLE = ['draft', 'failed'];
const MAX_CAPTION = 2200;

const channelOut = (c) => ({ ...c, slots: JSON.parse(c.slots) });
const POST_SQL = `SELECT p.id,p.video_id,p.channel_id,p.product_id,p.caption,p.scheduled_at,p.status,p.error,p.url,p.ord,p.auto,v.name,v.duration,v.size FROM posts p JOIN videos v ON v.id=p.video_id`;
const state = () => ({
  posts: all(POST_SQL + ' ORDER BY p.ord,p.id'), channels: all('SELECT * FROM channels ORDER BY id').map(channelOut),
  products: all('SELECT * FROM products ORDER BY id'), hasKey: !!setting('zernio_key'), sending: queue.length + (working ? 1 : 0),
});
const usedCaptions = (productId, exceptId = 0) => all('SELECT caption FROM posts WHERE product_id=? AND id<>?', productId, exceptId).map((x) => x.caption);
const captionFor = (productId, exceptId, opening) => makeCaption(one('SELECT * FROM products WHERE id=?', productId ?? 0), productId ? usedCaptions(productId, exceptId) : [], 5, opening);

// ---------- Nghe video để tự nhận sản phẩm và viết caption ----------
// posts.auto=1: đang chờ web tự điền. Người dùng sửa tay thì về 0 và web không đụng vào nữa.
function fillFrom(videoId, segments, note = null) {
  const products = all('SELECT * FROM products ORDER BY id'), found = segments ? detect(segments, products) : { product: products.find((x) => x.kind === 'other'), hook: '' };
  for (const p of all('SELECT * FROM posts WHERE video_id=? AND auto=1 ORDER BY id', videoId)) {
    const chosen = products.find((x) => x.id === p.product_id);
    const product = chosen ?? found.product;
    const opening = product?.kind === 'product' && product.id === found.product?.id ? found.hook : '';
    exec('UPDATE posts SET auto=0,product_id=?,caption=?,error=? WHERE id=?', product?.id ?? null, captionFor(product?.id, p.id, opening), note, p.id);
  }
}
const listener = new Listener((id, m) => {
  if (m.error) { console.error('Không nghe được video:', m.error); return fillFrom(id, null, 'Web không nghe được video này, hãy kiểm tra sản phẩm và caption'); }
  exec('UPDATE videos SET segments=? WHERE id=?', JSON.stringify(m.segments), id);
  fillFrom(id, m.segments);
});
const listen = (v) => (v.segments ? fillFrom(v.id, JSON.parse(v.segments)) : listener.add({ id: v.id, file: path.join(VIDEOS, v.file) }));
for (const v of all('SELECT DISTINCT v.* FROM videos v JOIN posts p ON p.video_id=v.id WHERE p.auto=1')) listen(v); // làm nốt việc dở lần trước

// ---------- Nhận video ----------
async function upload(req, q) {
  const name = path.basename(q.get('name') ?? '');
  const ext = path.extname(name).toLowerCase();
  if (!['.mp4', '.mov', '.webm'].includes(ext)) throw new Bad('Chỉ nhận video MP4, MOV hoặc WebM');
  const channels = (q.get('channels') ?? '').split(',').map(Number).filter(Boolean);
  if (!channels.length) throw new Bad('Chưa chọn kênh');
  for (const c of channels) need(one('SELECT 1 FROM channels WHERE id=?', c), 'Không tìm thấy kênh');
  const productId = Number(q.get('product')) || null;
  const given = (q.get('caption') ?? '').trim().slice(0, MAX_CAPTION);
  const tmp = path.join(VIDEOS, crypto.randomUUID() + ext);
  const hash = crypto.createHash('sha256'); let size = 0;
  try {
    await pipeline(req, new Transform({ transform(c, _, cb) { hash.update(c); size += c.length; cb(null, c); } }), fs.createWriteStream(tmp));
    if (!size) throw new Bad('Video rỗng');
    const digest = hash.digest('hex');
    let video = one('SELECT * FROM videos WHERE hash=?', digest);
    if (video) fs.rmSync(tmp, { force: true });
    else {
      let duration;
      try {
        const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', tmp]);
        const j = JSON.parse(stdout);
        if (!j.streams?.length) throw new Error();
        duration = Number(j.format.duration);
      } catch (e) {
        if (e.code === 'ENOENT') throw new Bad('Máy chưa cài ffmpeg');
        throw new Bad('File hỏng hoặc không phải video');
      }
      if (duration < 3 || duration > 600) throw new Bad('Video phải dài từ 3 giây đến 10 phút');
      const id = exec('INSERT OR IGNORE INTO videos(name,file,hash,size,duration) VALUES(?,?,?,?,?)', name, path.basename(tmp), digest, size, duration);
      video = one('SELECT * FROM videos WHERE hash=?', digest);
      if (!id.changes) fs.rmSync(tmp, { force: true });
      else await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.min(1, duration / 2)), '-i', tmp, '-frames:v', '1', '-vf', 'scale=270:-2', path.join(THUMBS, video.id + '.jpg')]).catch(() => {});
    }
    let created = 0;
    for (const c of channels) {
      if (one('SELECT 1 FROM posts WHERE video_id=? AND channel_id=?', video.id, c)) continue;
      exec('INSERT INTO posts(video_id,channel_id,product_id,caption,ord,auto) VALUES(?,?,?,?,?,?)', video.id, c, productId, given, Number(q.get('ord')) || Date.now(), given ? 0 : 1);
      created++;
    }
    if (created && !given) listen(video);
    return { created, duplicate: created < channels.length };
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

function cleanupVideo(id) {
  if (one('SELECT 1 FROM posts WHERE video_id=?', id)) return;
  const v = one('SELECT * FROM videos WHERE id=?', id);
  exec('DELETE FROM videos WHERE id=?', id);
  fs.rmSync(path.join(VIDEOS, v.file), { force: true });
  fs.rmSync(path.join(THUMBS, id + '.jpg'), { force: true });
}

// ---------- Gửi lịch sang Zernio, lần lượt từng bài ----------
const queue = []; let working = null;
function enqueue(ids, options) {
  const errors = [];
  let queued = 0;
  for (const id of ids) {
    const p = one('SELECT p.*,v.name,c.account_id,c.name channel FROM posts p JOIN videos v ON v.id=p.video_id JOIN channels c ON c.id=p.channel_id WHERE p.id=?', id);
    if (!p) continue;
    const no = (m) => errors.push(`${p.name} (${p.channel}): ${m}`);
    if (![...EDITABLE, 'unknown'].includes(p.status)) { no('đã được gửi rồi'); continue; }
    if (p.status !== 'unknown') {
      if (!p.account_id) { no('kênh chưa nối Zernio, hãy dùng mục Hẹn tay'); continue; }
      if (!p.scheduled_at) { no('chưa có giờ đăng'); continue; }
      if (p.scheduled_at < Date.now() + MIN_LEAD) { no('giờ đăng đã qua hoặc còn dưới 5 phút'); continue; }
      if (p.auto) { no('web đang nghe video, chờ một chút'); continue; }
      if (!p.caption.trim()) { no('chưa có caption'); continue; }
    }
    exec(`UPDATE posts SET status='sending',error=NULL WHERE id=?`, id);
    queue.push({ id, options }); queued++;
  }
  pump();
  return { queued, errors };
}
async function pump() {
  if (working) return;
  while ((working = queue.shift())) {
    try { await sendOne(working); }
    catch (e) { console.error('Gửi lỗi:', e.message); }
  }
  working = null;
}
const tiktokLeg = (accountId, options) => ({ platform: 'tiktok', accountId, platformOptions: {
  privacyLevel: 'PUBLIC_TO_EVERYONE', allowComment: options.comment, allowDuet: options.duet, allowStitch: options.stitch,
  videoMadeWithAi: options.ai, commercialContentType: options.commercial, contentPreviewConfirmed: true, expressConsentGiven: true } });
function sendOptions(b) {
  if (b.consent !== true) throw new Bad('Bạn cần xác nhận trước khi gửi');
  const o = b.options ?? {};
  if (!['none', 'brand_organic', 'brand_content'].includes(o.commercial)) throw new Bad('Khai báo quảng bá không hợp lệ');
  return { comment: !!o.comment, duet: !!o.duet, stitch: !!o.stitch, ai: !!o.ai, commercial: o.commercial };
}
async function sendOne({ id, options }) {
  let p = one('SELECT p.*,c.account_id FROM posts p JOIN channels c ON c.id=p.channel_id WHERE p.id=?', id);
  try {
    if (p.body && Date.now() - p.body_at > 23 * 3600e3) {
      exec(`UPDATE posts SET status='unknown',error=? WHERE id=?`, 'Đã quá 24 giờ nên không thể gửi lại an toàn. Hãy xem trên Zernio bài đã có chưa.', id);
      return;
    }
    if (!p.body) {
      const v = one('SELECT * FROM videos WHERE id=?', p.video_id);
      let url = v.remote_url;
      if (!url || Date.now() - v.remote_at > 6 * 86400e3) {
        url = await zernio.upload(path.join(VIDEOS, v.file), v.name, v.size);
        exec('UPDATE videos SET remote_url=?,remote_at=? WHERE id=?', url, Date.now(), v.id);
      }
      // Zernio đăng ngay nếu giờ hẹn đã qua, nên phải chặn lại sau khi tải lên xong.
      if (p.scheduled_at < Date.now() + 2 * 60e3) throw new Bad('Tải lên xong thì đã sát giờ đăng, hãy chọn giờ khác');
      const body = JSON.stringify({
        content: p.caption, mediaItems: [{ type: 'video', url }], scheduledFor: new Date(p.scheduled_at).toISOString(), timezone: 'Asia/Ho_Chi_Minh',
        platforms: [tiktokLeg(p.account_id, options)],
      });
      exec('UPDATE posts SET body=?,idem_key=?,body_at=? WHERE id=?', body, crypto.randomUUID(), Date.now(), id);
      p = one('SELECT * FROM posts WHERE id=?', id);
    } else if (p.scheduled_at < Date.now() + 60e3) {
      exec(`UPDATE posts SET status='unknown',error=? WHERE id=?`, 'Đã qua giờ đăng. Hãy xem trên Zernio bài đã có chưa.', id);
      return;
    }
    const r = await zernio.createPost(p.body, p.idem_key);
    exec(`UPDATE posts SET status='scheduled',remote_id=?,body=NULL,error=NULL WHERE id=?`, r.id, id);
  } catch (e) {
    const sent = !!one('SELECT body FROM posts WHERE id=?', id).body;
    if (sent && e.ambiguous) exec(`UPDATE posts SET status='unknown',error=? WHERE id=?`, e.message, id);
    else exec(`UPDATE posts SET status='failed',error=?,body=NULL WHERE id=?`, e.message, id);
  }
}

// ---------- Cập nhật kết quả đăng ----------
async function syncOne(p) {
  try {
    const r = await zernio.getPost(p.remote_id);
    const leg = r.platforms?.[0] ?? {};
    const msg = typeof leg.error === 'string' ? leg.error : leg.error?.message;
    if (leg.status === 'published') exec(`UPDATE posts SET status='published',url=?,error=NULL WHERE id=?`, leg.platformPostUrl || null, p.id);
    else if (leg.status === 'failed' || leg.status === 'cancelled') exec(`UPDATE posts SET status='rejected',error=? WHERE id=?`, msg || 'TikTok không nhận bài này', p.id);
    else {
      const at = Date.parse(leg.scheduledFor ?? r.scheduledFor); // giờ có thể đã được sửa ngay trên Zernio
      if (Number.isFinite(at)) exec('UPDATE posts SET scheduled_at=? WHERE id=?', at, p.id);
      exec('UPDATE posts SET error=? WHERE id=?', leg.hold ? 'Đang bị giữ: kênh cần kiểm tra trên Zernio' : leg.deferral ? 'Đang chờ vì chạm giới hạn đăng của TikTok' : null, p.id);
    }
  } catch (e) {
    if (e.status === 404) exec(`UPDATE posts SET status='failed',remote_id=NULL,error='Bài không còn trên Zernio' WHERE id=?`, p.id);
    else throw e;
  }
}
let syncing = false;
async function sync(everything) {
  if (syncing || !setting('zernio_key')) return;
  syncing = true;
  let failed = null;
  try {
    for (const p of all(`SELECT * FROM posts WHERE remote_id IS NOT NULL AND status='scheduled' AND (? OR scheduled_at<?)`, everything ? 1 : 0, Date.now())) {
      // Một bài hỏi bị lỗi thì vẫn hỏi tiếp các bài khác, và ghi rõ để người dùng thấy.
      try { await syncOne(p); }
      catch (e) { failed = e; exec('UPDATE posts SET error=? WHERE id=?', 'Chưa hỏi được kết quả: ' + e.message, p.id); }
    }
    if (failed && everything) throw new Bad(failed.message, 502);
  } finally { syncing = false; }
}
setInterval(() => sync(false).catch((e) => console.error('Cập nhật lỗi:', e.message)), Number(process.env.SYNC_MS ?? 20e3)).unref();

const MIN_LEAD = 5 * 60e3;
async function reschedule(id, ms) {
  const p = need(one('SELECT * FROM posts WHERE id=?', id), 'Không tìm thấy bài');
  if (p.status !== 'scheduled') throw new Bad('Chỉ đổi giờ được cho bài đã hẹn', 409);
  if (!Number.isFinite(ms)) throw new Bad('Giờ đăng không hợp lệ');
  if (p.scheduled_at < Date.now() + 2 * 60e3) throw new Bad('Bài này sắp đăng hoặc đang đăng nên không đổi giờ được nữa', 409);
  if (ms < Date.now() + MIN_LEAD) throw new Bad('Giờ mới phải cách hiện tại ít nhất 5 phút');
  if (one('SELECT 1 FROM posts WHERE channel_id=? AND scheduled_at=? AND id<>?', p.channel_id, ms, id)) throw new Bad('Kênh này đã có bài đúng giờ đó', 409);
  let r;
  try { r = await zernio.reschedule(p.remote_id, ms); }
  catch (e) {
    // Mất mạng giữa chừng thì hỏi lại xem Zernio đã nhận giờ mới chưa, không đoán.
    if (!e.ambiguous) throw new Bad('Không đổi được giờ: ' + e.message, 502);
    try { r = await zernio.getPost(p.remote_id); } catch { throw new Bad('Mất kết nối khi đổi giờ. Hãy bấm Cập nhật kết quả để xem giờ đang hẹn.', 502); }
  }
  const actual = Date.parse(r.platforms?.[0]?.scheduledFor ?? r.scheduledFor);
  if (Number.isFinite(actual)) exec('UPDATE posts SET scheduled_at=?,error=NULL WHERE id=?', actual, id);
  if (actual !== ms) throw new Bad('Zernio chưa nhận giờ mới, hãy thử lại', 502);
}

async function recaption(id, text) {
  const p = need(one('SELECT * FROM posts WHERE id=?', id), 'Không tìm thấy bài');
  if (p.status !== 'scheduled') throw new Bad('Chỉ sửa caption ở đây được cho bài đã hẹn', 409);
  if (p.scheduled_at < Date.now() + 2 * 60e3) throw new Bad('Bài này sắp đăng hoặc đang đăng nên không sửa caption được nữa', 409);
  const caption = typeof text === 'string' ? text.trim() : '';
  if (!caption) throw new Bad('Caption không được để trống');
  if (caption.length > MAX_CAPTION) throw new Bad(`Caption dài quá ${MAX_CAPTION} ký tự`);
  const same = (r) => typeof r.content === 'string' && r.content.replace(/\r\n/g, '\n').trim() === caption.replace(/\r\n/g, '\n');
  let r;
  try { r = await zernio.updatePost(p.remote_id, { content: caption }); }
  catch (e) {
    if (!e.ambiguous) throw new Bad('Không sửa được caption: ' + e.message, 502);
    try { r = await zernio.getPost(p.remote_id); } catch { r = {}; }
    if (!same(r)) throw new Bad('Mất kết nối khi sửa caption, chưa chắc Zernio đã nhận. Hãy bấm Lưu caption lại.', 502);
  }
  if (typeof r.content === 'string' && !same(r)) throw new Bad('Zernio chưa nhận caption mới, hãy thử lại', 502);
  exec('UPDATE posts SET caption=?,error=NULL WHERE id=?', caption, id);
}

async function rechannel(id, cid, b) {
  const p = need(one('SELECT * FROM posts WHERE id=?', id), 'Không tìm thấy bài');
  const c = need(one('SELECT * FROM channels WHERE id=?', cid), 'Không tìm thấy kênh');
  if (p.status !== 'scheduled') throw new Bad('Chỉ đổi kênh ở đây được cho bài đã hẹn', 409);
  if (p.channel_id === cid) throw new Bad('Bài đang ở kênh này rồi');
  if (p.scheduled_at < Date.now() + 2 * 60e3) throw new Bad('Bài này sắp đăng hoặc đang đăng nên không đổi kênh được nữa', 409);
  if (one('SELECT 1 FROM posts WHERE video_id=? AND channel_id=? AND id<>?', p.video_id, cid, id)) throw new Bad(`${c.name} đã có video này rồi`, 409);
  if (one('SELECT 1 FROM posts WHERE channel_id=? AND scheduled_at=? AND id<>?', cid, p.scheduled_at, id)) throw new Bad(`${c.name} đã có bài đúng giờ này. Hãy đổi giờ trước rồi chuyển kênh.`, 409);
  if (!c.account_id) { // Zernio không đăng được lên kênh này nên phải bỏ lịch bên đó
    if (b.unschedule !== true) throw new Bad(`${c.name} chưa nối Zernio`);
    await recall(id);
    exec('UPDATE posts SET channel_id=? WHERE id=?', cid, id);
    return { scheduled: false };
  }
  const leg = tiktokLeg(c.account_id, sendOptions(b));
  let r;
  try { r = await zernio.updatePost(p.remote_id, { platforms: [leg], scheduledFor: new Date(p.scheduled_at).toISOString(), timezone: 'Asia/Ho_Chi_Minh' }); }
  catch (e) {
    if (!e.ambiguous) throw new Bad('Không đổi được kênh: ' + e.message, 502);
    try { r = await zernio.getPost(p.remote_id); } catch { throw new Bad('Mất kết nối khi đổi kênh, chưa chắc Zernio đã đổi. Hãy mở Zernio xem bài đang ở kênh nào.', 502); }
  }
  const accs = (r.platforms ?? []).map((x) => x.accountId);
  if (!accs.includes(c.account_id)) throw new Bad('Zernio chưa nhận kênh mới, hãy thử lại', 502);
  if (accs.length > 1) { // bài đang nằm ở cả hai kênh: hủy hẳn để không đăng nhầm
    await recall(id);
    exec('UPDATE posts SET channel_id=? WHERE id=?', cid, id);
    return { scheduled: false };
  }
  exec('UPDATE posts SET channel_id=?,error=NULL WHERE id=?', cid, id);
  return { scheduled: true };
}

async function recall(id) {
  const p = need(one('SELECT * FROM posts WHERE id=?', id), 'Không tìm thấy bài');
  if (p.status === 'manual') { exec(`UPDATE posts SET status='draft' WHERE id=?`, id); return; }
  if (!['scheduled', 'rejected'].includes(p.status)) throw new Bad('Bài này không ở trạng thái đã hẹn');
  try { await zernio.deletePost(p.remote_id); }
  catch (e) {
    if (e.status === 400) await syncOne(p);
    if (e.status !== 404) throw new Bad('Không hủy được: ' + e.message, 502);
  }
  exec(`UPDATE posts SET status='draft',remote_id=NULL,error=NULL WHERE id=?`, id);
}

// ---------- API ----------
const idsOf = (b) => { if (!Array.isArray(b.ids) || !b.ids.length) throw new Bad('Chưa chọn bài nào'); return b.ids.map(Number); };
const editable = (id) => { const p = need(one('SELECT * FROM posts WHERE id=?', id), 'Không tìm thấy bài'); if (!EDITABLE.includes(p.status)) throw new Bad('Bài đã gửi. Hãy hủy lịch trước khi sửa.', 409); return p; };
const exportName = (i, ms) => `${String(i + 1).padStart(2, '0')}_${dayOf(ms).slice(5)}_${timeOf(ms).replace(':', 'h')}`;
const tx = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

const api = {
  'GET /api/state': () => state(),
  'POST /api/posts/update': (b) => tx(() => {
    for (const id of idsOf(b)) {
      const p = editable(id);
      if (b.caption !== undefined) exec('UPDATE posts SET caption=?,auto=0 WHERE id=?', String(b.caption).slice(0, MAX_CAPTION), id);
      if (b.product_id !== undefined) { // đổi sản phẩm thì viết lại caption cho khớp
        const pid = Number(b.product_id) || null;
        exec('UPDATE posts SET product_id=? WHERE id=?', pid, id);
        if (pid && !p.auto) exec('UPDATE posts SET caption=? WHERE id=?', captionFor(pid, id), id);
      }
      if (b.scheduled_at !== undefined) {
        const t = b.scheduled_at === null ? null : Number(b.scheduled_at);
        if (t !== null && !Number.isFinite(t)) throw new Bad('Giờ đăng không hợp lệ');
        if (t !== null && one('SELECT 1 FROM posts WHERE channel_id=? AND scheduled_at=? AND id<>?', p.channel_id, t, id)) throw new Bad('Kênh này đã có bài đúng giờ đó', 409);
        exec('UPDATE posts SET scheduled_at=? WHERE id=?', t, id);
      }
      if (b.channel_id !== undefined && Number(b.channel_id) !== p.channel_id) {
        need(one('SELECT 1 FROM channels WHERE id=?', b.channel_id), 'Không tìm thấy kênh');
        if (one('SELECT 1 FROM posts WHERE video_id=? AND channel_id=? AND id<>?', p.video_id, b.channel_id, id)) throw new Bad('Kênh kia đã có video này rồi', 409);
        exec('UPDATE posts SET channel_id=?,scheduled_at=NULL WHERE id=?', b.channel_id, id);
      }
      if (EDITABLE.includes(p.status)) exec(`UPDATE posts SET status='draft',error=NULL WHERE id=?`, id);
    }
  }),
  'POST /api/posts/captions': (b) => tx(() => {
    const ids = idsOf(b);
    if (Array.isArray(b.captions)) ids.slice(0, b.captions.length).forEach((id, i) => { editable(id); exec('UPDATE posts SET caption=?,auto=0 WHERE id=?', String(b.captions[i]).slice(0, MAX_CAPTION), id); });
    else for (const id of ids) { const p = editable(id); if (!p.product_id) throw new Bad('Có video chưa chọn sản phẩm'); exec('UPDATE posts SET caption=?,auto=0 WHERE id=?', captionFor(p.product_id, id), id); }
  }),
  'POST /api/posts/autoschedule': (b) => tx(() => {
    const ids = new Set(idsOf(b));
    if (!/^\d{4}-\d\d-\d\d$/.test(b.startDay ?? '')) throw new Bad('Ngày bắt đầu không hợp lệ');
    const posts = all('SELECT * FROM posts ORDER BY ord,id').filter((p) => ids.has(p.id) && EDITABLE.includes(p.status));
    const moving = new Set(posts.map((p) => p.id));
    const taken = all('SELECT id,channel_id,scheduled_at FROM posts WHERE scheduled_at IS NOT NULL').filter((p) => !moving.has(p.id));
    const slotsByChannel = new Map(all('SELECT * FROM channels').map((c) => [c.id, JSON.parse(c.slots)]));
    const plan = autoSchedule({ posts, slotsByChannel, taken, startDay: b.startDay, now: Date.now() });
    for (const [id, ms] of plan) exec(`UPDATE posts SET scheduled_at=?,status='draft',error=NULL WHERE id=?`, ms, id);
    const days = [...plan.values()].map(dayOf).sort();
    return { count: plan.size, from: days[0], to: days.at(-1) };
  }),
  'POST /api/posts/delete': (b) => {
    const rows = idsOf(b).map((id) => need(one('SELECT * FROM posts WHERE id=?', id), 'Không tìm thấy bài'));
    if (rows.some((p) => !['draft', 'failed', 'published', 'manual'].includes(p.status))) throw new Bad('Có bài đang hẹn trên Zernio. Hãy hủy lịch trước.', 409);
    tx(() => rows.forEach((p) => exec('DELETE FROM posts WHERE id=?', p.id)));
    new Set(rows.map((p) => p.video_id)).forEach(cleanupVideo);
  },
  'POST /api/posts/send': (b) => { const o = sendOptions(b); return enqueue(idsOf(b), o); },
  'POST /api/posts/reschedule': (b) => reschedule(Number(b.id), Number(b.scheduled_at)),
  'POST /api/posts/recaption': (b) => recaption(Number(b.id), b.caption),
  'POST /api/posts/rechannel': (b) => rechannel(Number(b.id), Number(b.channel_id), b),
  'POST /api/posts/recall': async (b) => { for (const id of idsOf(b)) await recall(id); },
  'POST /api/posts/manual': (b) => tx(() => { // người dùng đã tự hẹn bài này trên TikTok Studio
    for (const id of idsOf(b)) { const p = editable(id); if (!p.scheduled_at) throw new Bad('Bài chưa có giờ đăng'); exec(`UPDATE posts SET status='manual',error=NULL WHERE id=?`, id); }
  }),
  'POST /api/export': (b) => {
    const c = need(one('SELECT * FROM channels WHERE id=?', b.channel_id ?? 0), 'Không tìm thấy kênh');
    const dir = path.join(DATA, 'hen-tay', `kenh-${c.id}`);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const rows = all(`SELECT p.*,v.file FROM posts p JOIN videos v ON v.id=p.video_id WHERE channel_id=? AND status IN('draft','failed') AND scheduled_at>? ORDER BY scheduled_at`, c.id, Date.now());
    if (!rows.length) throw new Bad('Kênh này chưa có bài nào đã xếp giờ');
    rows.forEach((p, i) => {
      const name = exportName(i, p.scheduled_at), dst = path.join(dir, name + path.extname(p.file)), src = path.join(VIDEOS, p.file);
      try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); } // hard link: không tốn thêm ổ đĩa
      fs.writeFileSync(path.join(dir, name + '.txt'), p.caption);
    });
    if (!process.env.NO_OPEN && process.platform === 'win32') execFile('explorer.exe', [dir], () => {});
    return { count: rows.length, dir };
  },
  // Trong app, link ngoài mở bằng trình duyệt thường vì ở đó người dùng đã đăng nhập sẵn.
  'POST /api/open': (b) => {
    let u; try { u = new URL(b.url); } catch { throw new Bad('Link không hợp lệ'); }
    if (u.protocol !== 'https:' || !/^(.+\.)?(tiktok|zernio)\.com$/.test(u.hostname)) throw new Bad('Link không được phép mở');
    if (!process.env.NO_OPEN) execFile('explorer.exe', [u.href], () => {});
  },
  'POST /api/posts/resolve': (b) => { // người dùng đã tự xem trên Zernio và thấy không có bài
    for (const id of idsOf(b)) exec(`UPDATE posts SET status='draft',body=NULL,error=NULL WHERE id=? AND status='unknown'`, id);
  },
  'POST /api/sync': () => sync(true),
  'POST /api/channels/save': (b) => {
    const name = String(b.name ?? '').trim(); if (!name) throw new Bad('Tên kênh đang trống');
    const slots = [...new Set(b.slots ?? [])].sort();
    if (!slots.length || slots.some((s) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(s))) throw new Bad('Khung giờ phải có dạng 07:30, 19:00');
    if (slots.length > 15) throw new Bad('TikTok thường chỉ cho khoảng 15 bài mỗi ngày mỗi kênh');
    const color = /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#475569', acc = b.account_id || null;
    if (acc && one('SELECT 1 FROM channels WHERE account_id=? AND id<>?', acc, b.id ?? 0)) throw new Bad('Tài khoản TikTok này đã nối với kênh khác');
    if (b.id) {
      const old = need(one('SELECT * FROM channels WHERE id=?', b.id), 'Không tìm thấy kênh');
      if (old.account_id !== acc && one(`SELECT 1 FROM posts WHERE channel_id=? AND status IN('sending','unknown','scheduled')`, b.id)) throw new Bad('Kênh đang có bài hẹn, chưa thể đổi tài khoản TikTok');
      exec('UPDATE channels SET name=?,slots=?,color=?,account_id=?,username=? WHERE id=?', name, JSON.stringify(slots), color, acc, b.username || null, b.id);
    } else exec('INSERT INTO channels(name,slots,color,account_id,username) VALUES(?,?,?,?,?)', name, JSON.stringify(slots), color, acc, b.username || null);
  },
  'POST /api/channels/delete': (b) => {
    if (one('SELECT 1 FROM posts WHERE channel_id=?', b.id)) throw new Bad('Kênh vẫn còn bài, chưa thể xóa');
    exec('DELETE FROM channels WHERE id=?', b.id);
  },
  'POST /api/products/save': (b) => {
    const name = String(b.name ?? '').trim(); if (!name) throw new Bad('Tên sản phẩm đang trống');
    const v = [name, ...['match', 'hooks', 'ctas', 'fixed_tags', 'pool_tags', 'heard'].map((k) => String(b[k] ?? ''))];
    if (b.id) { exec('UPDATE products SET name=?,match=?,hooks=?,ctas=?,fixed_tags=?,pool_tags=?,heard=? WHERE id=?', ...v, b.id); return { id: b.id }; }
    return { id: Number(exec('INSERT INTO products(name,match,hooks,ctas,fixed_tags,pool_tags,heard) VALUES(?,?,?,?,?,?,?)', ...v).lastInsertRowid) };
  },
  'POST /api/products/delete': (b) => { if (one(`SELECT 1 FROM products WHERE id=? AND kind<>'product'`, b.id)) throw new Bad('Đây là mẫu dự phòng của web nên không xóa được'); exec('DELETE FROM products WHERE id=?', b.id); },
  'POST /api/key': async (b) => {
    const old = setting('zernio_key');
    setSetting('zernio_key', String(b.key ?? '').trim());
    if (!b.key) return { accounts: [] };
    try { return { accounts: await zernio.accounts() }; } catch (e) { setSetting('zernio_key', old); throw e; }
  },
  'GET /api/accounts': async () => ({ accounts: await zernio.accounts() }),
};

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' };
function sendFile(req, res, file) {
  let st; try { st = fs.statSync(file); } catch { res.writeHead(404).end(); return; }
  const type = MIME[path.extname(file)] ?? 'application/octet-stream';
  const h = { 'Content-Type': type.startsWith('text') ? type + '; charset=utf-8' : type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  const start = m ? Number(m[1]) : 0, end = m && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
  if (m && start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }).end(); return; }
  res.writeHead(m ? 206 : 200, { ...h, 'Content-Length': end - start + 1, ...(m && { 'Content-Range': `bytes ${start}-${end}/${st.size}` }) });
  pipeline(fs.createReadStream(file, { start, end }), res).catch(() => {});
}
async function readJson(req) {
  let s = ''; for await (const c of req.setEncoding('utf8')) { s += c; if (s.length > 5e6) throw new Bad('Dữ liệu quá lớn', 413); }
  try { return s ? JSON.parse(s) : {}; } catch { throw new Bad('Dữ liệu không hợp lệ'); }
}

export const server = http.createServer(async (req, res) => {
  const json = (code, data) => res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data ?? { ok: true }));
  try {
    // Chỉ trang này trên chính máy này được gọi, website khác không điều khiển được.
    if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) throw new Bad('Không được phép', 403);
    if (req.method !== 'GET' && req.headers['x-lich'] !== '1') throw new Bad('Không được phép', 403);
    const u = new URL(req.url, 'http://localhost');
    if (req.method === 'PUT' && u.pathname === '/api/upload') return json(200, await upload(req, u.searchParams));
    const h = api[`${req.method} ${u.pathname}`];
    if (h) return json(200, await h(req.method === 'POST' ? await readJson(req) : {}));
    const media = /^\/(video|thumb)\/(\d+)$/.exec(u.pathname);
    if (media) {
      const v = need(one('SELECT * FROM videos WHERE id=?', Number(media[2])), 'Không tìm thấy video');
      return sendFile(req, res, media[1] === 'video' ? path.join(VIDEOS, v.file) : path.join(THUMBS, v.id + '.jpg'));
    }
    const page = { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css', '/icon.png': 'icon.png' }[u.pathname];
    if (req.method === 'GET' && page) return sendFile(req, res, path.join(ROOT, 'public', page));
    throw new Bad('Không tìm thấy', 404);
  } catch (e) {
    const code = e instanceof Bad ? e.code : e.name === 'Error' && 'ambiguous' in e ? 502 : 500;
    if (code === 500) console.error(e);
    if (!res.headersSent) json(code, { error: e.message });
  }
});
server.requestTimeout = 0;
server.on('close', () => listener.stop());
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Web đang chạy sẵn rồi: http://localhost:${PORT}` : e); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => console.log(`Lịch đăng TikTok: http://localhost:${PORT}`));
