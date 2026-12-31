import { randomUUID } from 'node:crypto';
import { openAsBlob } from 'node:fs';

export class ZernioError extends Error {
  /** ambiguous = không biết chắc phía Zernio đã xử lý lệnh hay chưa */
  constructor(message, { status = 0, code = '', ambiguous = false } = {}) { super(message); Object.assign(this, { status, code, ambiguous }); }
}

const VI = {
  invalid_credentials: 'Khóa Zernio không đúng hoặc đã hết hạn',
  reconnect_required: 'Kênh TikTok cần được kết nối lại trên Zernio',
  duplicate_content: 'Zernio báo nội dung này vừa được gửi cho kênh trong 24 giờ qua',
  rate_limited: 'Gửi quá nhanh, hãy thử lại sau ít phút',
};

export class Zernio {
  constructor(getKey, base = process.env.ZERNIO_BASE ?? 'https://api.zernio.com/v2') { this.getKey = getKey; this.base = base; }

  async call(method, path, { body, idem, timeout = 60e3 } = {}) {
    const key = this.getKey();
    if (!key) throw new ZernioError('Chưa nhập khóa Zernio trong Cài đặt', { code: 'no_key' });
    const headers = { Authorization: `Bearer ${key}` };
    if (body) headers['Content-Type'] = 'application/json';
    // Zernio bắt buộc mã này ở mọi lệnh ghi, kể cả lệnh tải video và hủy bài.
    if (method !== 'GET') headers['Idempotency-Key'] = idem ?? randomUUID();
    let res, data;
    try {
      res = await fetch(this.base + path, { method, headers, body, signal: AbortSignal.timeout(timeout) });
      data = await res.json().catch(() => ({}));
    } catch (e) {
      throw new ZernioError('Không kết nối được Zernio: ' + (e.cause?.code ?? e.message), { ambiguous: true });
    }
    if (!res.ok) {
      const e = data.error ?? {};
      const detail = e.issues?.map((i) => `${[].concat(i.path ?? []).join('.')}: ${i.message}`).join('; ');
      throw new ZernioError(VI[e.code] ?? ([e.message, detail].filter(Boolean).join(' - ') || `Zernio trả lỗi ${res.status}`),
        { status: res.status, code: e.code, ambiguous: res.status >= 500 || e.code === 'idempotency_key_in_progress' });
    }
    return data;
  }

  async accounts() {
    const out = []; let cursor = '';
    do {
      const r = await this.call('GET', `/accounts?platform=tiktok&limit=100${cursor && '&cursor=' + encodeURIComponent(cursor)}`);
      out.push(...r.data.map((a) => ({ id: a.id, username: a.username, displayName: a.displayName, status: a.status, needsReconnection: a.needsReconnection })));
      cursor = r.pagination?.hasMore ? r.pagination.nextCursor : '';
    } while (cursor);
    return out;
  }

  async upload(file, filename, size) {
    const type = /\.webm$/i.test(filename) ? 'video/webm' : /\.mov$/i.test(filename) ? 'video/quicktime' : 'video/mp4';
    const up = await this.call('POST', '/media/uploads', { body: JSON.stringify({ filename, contentType: type, size }) });
    let put;
    try {
      put = await fetch(up.uploadUrl, { method: 'PUT', headers: { 'Content-Type': type }, body: await openAsBlob(file, { type }), signal: AbortSignal.timeout(30 * 60e3) });
    } catch (e) { throw new ZernioError('Tải video lên bị gián đoạn: ' + (e.cause?.code ?? e.message)); }
    if (!put.ok) throw new ZernioError(`Tải video lên thất bại (${put.status})`);
    const done = await this.call('POST', `/media/uploads/${encodeURIComponent(up.id)}/complete`);
    return done.url ?? up.url;
  }

  createPost(body, idem) { return this.call('POST', '/posts', { body, idem }); }
  getPost(id) { return this.call('GET', `/posts/${encodeURIComponent(id)}`); }
  /** Chỉ gửi phần cần đổi; Zernio giữ nguyên video và các mục còn lại. */
  updatePost(id, fields) { return this.call('PATCH', `/posts/${encodeURIComponent(id)}`, { body: JSON.stringify(fields) }); }
  reschedule(id, ms) { return this.updatePost(id, { scheduledFor: new Date(ms).toISOString(), timezone: 'Asia/Ho_Chi_Minh' }); }
  deletePost(id) { return this.call('DELETE', `/posts/${encodeURIComponent(id)}`); }
}
