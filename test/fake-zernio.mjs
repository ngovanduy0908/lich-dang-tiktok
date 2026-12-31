// Zernio giả lập để thử, không gửi gì ra ngoài.
import http from 'node:http';
export function fakeZernio(port = 0) {
  const f = { posts: new Map(), keys: new Map(), made: 0, uploads: 0, bytes: 0, dropNext: false, rejectNext: false };
  const srv = http.createServer(async (q, r) => {
    const chunks = []; for await (const c of q) chunks.push(c); const raw = Buffer.concat(chunks);
    const base = `http://127.0.0.1:${srv.address().port}`, out = (c, d) => r.writeHead(c, { 'Content-Type': 'application/json' }).end(JSON.stringify(d));
    if (q.method === 'PUT') { f.bytes += raw.length; return r.writeHead(q.headers.authorization ? 400 : 200).end(); }
    if (q.headers.authorization !== 'Bearer sk_test') return out(401, { error: { code: 'invalid_credentials', message: 'bad' } });
    // Zernio thật từ chối mọi lệnh ghi thiếu mã chống trùng.
    if (q.method !== 'GET' && !q.headers['idempotency-key']) return out(400, { error: { code: 'invalid_field_value', message: 'Idempotency-Key header is required.' } });
    if (q.url.startsWith('/accounts')) return out(200, { data: [{ id: 'a1', username: 'kenh_mot', status: 'connected' }, { id: 'a2', username: 'kenh_hai', status: 'connected' }], pagination: { hasMore: false } });
    if (q.url === '/media/uploads') { const id = 'u' + ++f.uploads; return out(201, { id, uploadUrl: `${base}/put/${id}`, url: `${base}/${id}.mp4`, expiresIn: 3600 }); }
    if (q.url.endsWith('/complete')) return out(200, { url: `${base}/${q.url.split('/')[3]}.mp4`, status: 'completed' });
    if (q.url === '/posts') {
      const k = q.headers['idempotency-key'], old = f.keys.get(k);
      if (old) return old.raw === raw.toString() ? out(201, old.post) : out(422, { error: { code: 'idempotency_key_reused', message: 'reused' } });
      if (f.rejectNext) { f.rejectNext = false; return out(400, { error: { code: 'invalid_field_value', message: 'Sai noi dung', issues: [] } }); }
      const b = JSON.parse(raw), id = 'post_' + ++f.made, post = { id, status: 'scheduled', scheduledFor: b.scheduledFor, content: b.content, body: b, platforms: [{ platform: 'tiktok', accountId: b.platforms?.[0]?.accountId, status: 'pending', scheduledFor: b.scheduledFor }] };
      f.posts.set(id, post); f.keys.set(k, { raw: raw.toString(), post });
      if (f.dropNext) { f.dropNext = false; return r.destroy(); }
      return out(201, post);
    }
    const p = f.posts.get(q.url.split('/')[2]); if (!p) return out(404, { error: { code: 'post_not_found', message: 'Post not found.' } });
    if (q.method === 'DELETE') { f.posts.delete(p.id); return out(200, { id: p.id, deleted: true }); }
    if (q.method === 'PATCH') {
      if (p.platforms[0].status === 'published') return out(400, { error: { code: 'invalid_resource_state', message: 'Published' } });
      const c = JSON.parse(raw);
      if (f.lostNext) { f.lostNext = false; return r.destroy(); } // mất mạng trước khi kịp lưu
      if (c.scheduledFor) p.scheduledFor = p.platforms[0].scheduledFor = c.scheduledFor;
      if (c.platforms) {
        if (c.platforms.some((x) => !x.platformOptions?.expressConsentGiven)) return out(400, { error: { code: 'invalid_field_value', message: 'consent' } });
        const legs = c.platforms.map((x) => ({ platform: 'tiktok', accountId: x.accountId, status: 'pending', scheduledFor: p.scheduledFor }));
        p.platforms = f.mergeNext ? [...p.platforms, ...legs] : legs; f.mergeNext = false; p.options = c.platforms[0].platformOptions;
      }
      if ('content' in c) p.content = c.content;
      if (f.dropNext) { f.dropNext = false; return r.destroy(); }
      return out(200, p);
    }
    if (p.broken) return out(500, { error: { code: 'internal', message: 'loi may chu' } });
    out(200, p);
  });
  return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok(Object.assign(f, { srv, url: `http://127.0.0.1:${srv.address().port}` }))));
}
