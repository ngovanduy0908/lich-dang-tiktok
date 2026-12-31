const $ = (s, el = document) => el.querySelector(s);
/** Tạo phần tử; chuỗi luôn đi qua textContent nên caption không thể chèn mã. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && k !== 'list' && k !== 'draggable') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const VN = 7 * 3600e3, DAY = 86400e3;
const day = (ms) => new Date(ms + VN).toISOString().slice(0, 10);
const hm = (ms) => new Date(ms + VN).toISOString().slice(11, 16);
const toMs = (d, t) => Date.parse(`${d}T${t}:00+07:00`);
const dm = (d) => d.slice(8) + '/' + d.slice(5, 7);
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const wd = (d) => WD[new Date(d + 'T00:00:00Z').getUTCDay()];
const ST = { draft: 'Nháp', sending: 'Đang gửi', scheduled: 'Đã hẹn', published: 'Đã đăng', failed: 'Chưa gửi được', rejected: 'Đăng lỗi', unknown: 'Chưa rõ kết quả', manual: 'Đã hẹn tay' };
const EDIT = ['draft', 'failed'];
// Đã tới giờ nhưng Zernio chưa xác nhận: video có thể đã hiện trên TikTok rồi.
const pending = new Map(); // giờ mới đang chọn cho bài đã hẹn, chưa bấm Lưu
const pendingCap = new Map(); // caption mới của bài đã hẹn, chưa bấm Lưu
const LEAD = 5 * 60e3;
const movable = (p) => p.status === 'scheduled' && p.scheduled_at > Date.now() + 2 * 60e3;
const reschedule = (p, ms) => act('/api/posts/reschedule', { id: p.id, scheduled_at: ms }, `Đã đổi sang ${hm(ms)} ngày ${dm(day(ms))}.`);
const due = (p) => p.status === 'scheduled' && p.scheduled_at < Date.now();
const label = (p) => (p.auto ? 'Đang viết caption' : due(p) ? 'Đang đăng, chờ xác nhận' : ST[p.status]);

let S = { posts: [], channels: [], products: [], hasKey: false }, accounts = null;
let tab = location.hash.slice(1) || 'videos', filter = 'todo', sel = new Set(), weekStart = null, prodId = null;
const memo = JSON.parse(localStorage.getItem('lich') ?? '{}');
const keep = (o) => localStorage.setItem('lich', JSON.stringify(Object.assign(memo, o)));

function toast(msg, bad) { const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, msg); $('#toasts').append(t); setTimeout(() => t.remove(), bad ? 9000 : 4000); }
async function call(method, url, body) {
  const r = await fetch(url, { method, headers: { 'X-Lich': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).catch(() => { throw new Error('Mất kết nối với web. Hãy đóng rồi mở lại app.'); });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
}
/** Gọi API, báo kết quả rồi tải lại màn hình. */
async function act(url, body, ok) {
  try { const r = await call('POST', url, body); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); await refresh(); return r; }
  catch (e) { toast(e.message, true); await refresh().catch(() => {}); return null; }
}
async function refresh() {
  const before = new Set(S.posts.filter((p) => p.status === 'scheduled').map((p) => p.id));
  S = await call('GET', '/api/state');
  const live = S.posts.filter((p) => p.status === 'published' && before.has(p.id)).length;
  if (live) toast(`${live} bài vừa lên TikTok, xem ở mục Đã đăng.`);
  const ids = new Set(S.posts.map((p) => p.id)); sel = new Set([...sel].filter((i) => ids.has(i))); render(); }
const chan = (id) => S.channels.find((c) => c.id === id);
const thumb = (p) => `background-image:url(/thumb/${p.video_id})`;
function dialog(...kids) { const d = $('#dlg'); d.replaceChildren(...kids.flat(3).filter(Boolean)); d.onclose = () => d.replaceChildren(); d.showModal(); return d; }
const closeDlg = () => $('#dlg').close();
const cancelBtn = () => h('button', { onclick: closeDlg }, 'Đóng');
const preview = (p) => dialog(h('video', { src: `/video/${p.video_id}`, controls: true, autoplay: true }), h('p', { class: 'small mute' }, p.name), h('pre', {}, p.caption), h('div', { class: 'row', style: 'margin-top:12px' }, cancelBtn()));

// ---------- Nhận video ----------
let up = null;
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
function guessProduct(path) {
  const words = ' ' + norm(path).replace(/[^a-z0-9]+/g, ' ') + ' ';
  return S.products.find((p) => (p.match ?? '').split(',').some((k) => k.trim() && words.includes(' ' + norm(k).replace(/[^a-z0-9]+/g, ' ').trim() + ' ')))?.id;
}
async function filesFrom(dt) {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean), out = entries.length ? [] : [...dt.files];
  const walk = async (e) => {
    if (e.isFile) { const f = await new Promise((ok, no) => e.file(ok, no)); f.where = e.fullPath; out.push(f); }
    else { const rd = e.createReader(); for (;;) { const b = await new Promise((ok, no) => rd.readEntries(ok, no)); if (!b.length) break; for (const x of b) await walk(x); } }
  };
  for (const e of entries) await walk(e);
  return out;
}
async function addFiles(files) {
  if (up) return toast('Đang nhận loạt video trước, chờ một chút nhé.', true);
  const pathOf = (f) => f.where || f.webkitRelativePath || f.name;
  const stem = (f) => pathOf(f).replace(/\.[^.]+$/, '').toLowerCase();
  const vids = files.filter((f) => /\.(mp4|mov|webm)$/i.test(f.name)).sort((a, b) => pathOf(a).localeCompare(pathOf(b), 'vi', { numeric: true }));
  if (!vids.length) return toast('Không thấy video MP4, MOV hoặc WebM nào.', true);
  if (!S.channels.length) return toast('Hãy thêm kênh trước.', true);
  const texts = new Map(); for (const f of files) if (/\.txt$/i.test(f.name) && f.size < 10000) texts.set(stem(f), await f.text());
  const mode = memo.mode ?? 'split', chans = S.channels.map((c) => c.id);
  up = { total: vids.length, done: 0, bytes: vids.reduce((n, f) => n + f.size, 0), sent: new Map() };
  const errs = []; let dup = 0, base = Date.now();
  const one = (f, i) => new Promise((ok) => {
    const product = memo.product && memo.product !== 'auto' ? memo.product : guessProduct(pathOf(f)) ?? '';
    const channels = mode === 'all' ? chans : mode === 'split' ? [chans[i % chans.length]] : [Number(mode)].filter((c) => chans.includes(c));
    const q = new URLSearchParams({ name: f.name, product, channels: channels.join(','), ord: base + i / 1000, caption: texts.get(stem(f)) ?? '' });
    const x = new XMLHttpRequest(); x.open('PUT', '/api/upload?' + q); x.setRequestHeader('X-Lich', '1');
    x.upload.onprogress = (e) => { up.sent.set(i, e.loaded); drawProgress(); };
    x.onloadend = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} if (x.status !== 200) errs.push(`${f.name}: ${j.error ?? 'không nhận được'}`); else if (j.duplicate) dup++; up.done++; drawProgress(); ok(); };
    x.send(f);
  });
  render();
  for (let i = 0; i < vids.length; i++) await one(vids[i], i); // lần lượt để caption xoay vòng đúng thứ tự
  const n = vids.length - errs.length - dup; up = null;
  if (n) toast(`Đã thêm ${n} video.`); if (dup) toast(`${dup} video đã có sẵn nên được bỏ qua.`); if (errs.length) toast(errs.slice(0, 6).join('\n'), true);
  filter = 'todo'; await refresh();
}
function drawProgress() { const p = $('#prog'); if (!p || !up) return; p.value = [...up.sent.values()].reduce((a, b) => a + b, 0) / up.bytes; $('#progt').textContent = `Đang nhận ${up.done}/${up.total} video`; }

function dropZone() {
  if (up) return h('div', { class: 'drop' }, h('strong', { id: 'progt' }, `Đang nhận ${up.done}/${up.total} video`), h('progress', { id: 'prog', max: 1, value: 0 }));
  const pick = h('input', { type: 'file', multiple: true, accept: '.mp4,.mov,.webm,.txt', hidden: true, onchange: (e) => addFiles([...e.target.files]) });
  const opt = (v, t, cur) => h('option', { value: v, selected: String(cur) === String(v) }, t);
  return h('div', { class: 'drop' }, h('strong', {}, 'Kéo nhiều video hoặc cả thư mục vào đây'),
    h('span', { class: 'mute' }, 'Web tự nghe video để nhận ra sản phẩm, viết caption và hashtag'), pick,
    h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => pick.click() }, 'Chọn video'),
      h('label', {}, 'Sản phẩm ', h('select', { onchange: (e) => keep({ product: e.target.value }) }, opt('auto', 'Tự nhận từ video', memo.product ?? 'auto'), S.products.map((p) => opt(p.id, p.name, memo.product)))),
      h('label', {}, 'Đăng lên ', h('select', { onchange: (e) => keep({ mode: e.target.value }) }, opt('split', 'Chia đều các kênh', memo.mode ?? 'split'), opt('all', 'Tất cả các kênh', memo.mode), S.channels.map((c) => opt(c.id, 'Chỉ ' + c.name, memo.mode))))));
}

// ---------- Màn Video ----------
const FILTERS = { todo: ['Cần làm', (p) => [...EDIT, 'unknown', 'rejected'].includes(p.status)], sent: ['Đã hẹn', (p) => ['sending', 'scheduled', 'manual'].includes(p.status)], done: ['Đã đăng', (p) => p.status === 'published'] };
function videosView() {
  const list = S.posts.filter(FILTERS[filter][1]), chosen = list.filter((p) => sel.has(p.id)), ids = chosen.map((p) => p.id), ed = chosen.length > 0 && chosen.every((p) => EDIT.includes(p.status));
  const has = (...s) => chosen.length > 0 && chosen.every((p) => s.includes(p.status));
  const allBox = h('input', { type: 'checkbox', checked: list.length > 0 && ids.length === list.length, onchange: (e) => { sel = new Set(e.target.checked ? list.map((p) => p.id) : []); render(); } });
  return [dropZone(),
    h('div', { class: 'bar' }, h('div', { class: 'row' },
      h('label', { class: 'c' }, allBox, chosen.length ? `Đã chọn ${chosen.length}` : 'Chọn tất cả'),
      h('div', { class: 'row', role: 'group' }, Object.entries(FILTERS).map(([k, [t, f]]) => h('button', { style: k === filter ? 'border-color:var(--main);color:var(--main);font-weight:600' : '', onclick: () => { filter = k; sel.clear(); render(); } }, `${t} (${S.posts.filter(f).length})`))),
      filter === 'todo' && [h('button', { disabled: !ed, onclick: () => scheduleDlg(ids) }, 'Tự xếp lịch'),
        h('button', { disabled: !ed, onclick: () => act('/api/posts/captions', { ids }, 'Đã đổi caption.') }, 'Đổi caption khác'),
        h('button', { disabled: !ed, onclick: () => pasteDlg(ids) }, 'Dán caption hàng loạt'),
        h('button', { class: 'main', disabled: !has('draft', 'failed', 'unknown'), onclick: () => sendDlg(chosen) }, 'Gửi lịch')],
      has('scheduled', 'rejected', 'manual') && h('button', { onclick: () => act('/api/posts/recall', { ids }, 'Đã hủy lịch, bài về lại Nháp.') }, 'Hủy lịch'),
      filter === 'sent' && S.hasKey && h('button', { onclick: () => act('/api/sync', {}, 'Đã cập nhật.') }, 'Cập nhật kết quả'),
      has('draft', 'failed', 'published', 'manual') && h('button', { class: 'bad', onclick: () => deleteDlg(ids) }, 'Xóa'))),
    list.length ? list.map(rowOf) : h('div', { class: 'empty' }, filter === 'todo' ? 'Chưa có video nào cần làm. Kéo video vào ô phía trên để bắt đầu.' : 'Chưa có bài nào ở mục này.')];
}
/** Giữ nguyên hàng không đổi để trang không nháy và không nhảy lên đầu; hàng vừa bị chạm vào luôn được dựng lại theo dữ liệu thật. */
const rows = new Map();
function rowOf(p) {
  const key = JSON.stringify([p, sel.has(p.id), pending.get(p.id), pendingCap.get(p.id), movable(p), due(p), S.channels, S.products.map((x) => [x.id, x.name, x.kind])]);
  const old = rows.get(p.id); if (old?.key === key) return old.el;
  const el = postRow(p), row = { key, el }; rows.set(p.id, row);
  for (const t of ['input', 'change']) el.addEventListener(t, () => { row.key = null; }, true);
  return el;
}
function postRow(p) {
  const ed = EDIT.includes(p.status), mv = movable(p); if (!mv) { pending.delete(p.id); pendingCap.delete(p.id); }
  const upd = (o) => act('/api/posts/update', { ids: [p.id], ...o });
  const d = h('input', { type: 'date', value: pending.get(p.id)?.d ?? (p.scheduled_at ? day(p.scheduled_at) : ''), min: day(Date.now()), disabled: !ed && !mv, 'aria-label': 'Ngày đăng' });
  const t = h('input', { type: 'time', value: pending.get(p.id)?.t ?? (p.scheduled_at ? hm(p.scheduled_at) : ''), disabled: !ed && !mv, 'aria-label': 'Giờ đăng' });
  const when = () => { if (d.value && t.value) upd({ scheduled_at: toMs(d.value, t.value) }); else if (!d.value && !t.value && p.scheduled_at) upd({ scheduled_at: null }); };
  d.onchange = t.onchange = when;
  // Bài đã hẹn nằm bên Zernio nên chỉ đổi khi bấm Lưu, tránh gửi đi lúc mới sửa được một nửa.
  const save = h('div', { class: 'stack' }, h('button', { class: 'main', onclick: async () => {
    if (!d.value || !t.value) return toast('Hãy chọn đủ ngày và giờ.', true);
    const ms = toMs(d.value, t.value); if (ms < Date.now() + LEAD) return toast('Giờ mới phải cách hiện tại ít nhất 5 phút.', true);
    save.querySelector('button').disabled = true; if (await reschedule(p, ms)) { pending.delete(p.id); render(); } else save.querySelector('button').disabled = false; } }, 'Lưu giờ mới'),
    h('button', { onclick: () => { pending.delete(p.id); render(); } }, 'Giữ giờ cũ'));
  if (mv) {
    const changed = () => { const same = d.value === day(p.scheduled_at) && t.value === hm(p.scheduled_at); same ? pending.delete(p.id) : pending.set(p.id, { d: d.value, t: t.value }); save.hidden = same; };
    d.oninput = t.oninput = d.onchange = t.onchange = changed; changed();
  }
  const text = pendingCap.get(p.id) ?? p.caption;
  const cnt = h('span', { class: 'small mute' }, `${text.length}/2200`);
  const saveCap = mv && h('div', { class: 'row', hidden: !pendingCap.has(p.id) }, h('button', { class: 'main', onclick: async (e) => {
    const caption = (pendingCap.get(p.id) ?? '').trim(); if (!caption) return toast('Caption không được để trống.', true);
    const b = e.currentTarget; b.disabled = true;
    if (await act('/api/posts/recaption', { id: p.id, caption }, 'Đã lưu caption mới.')) { pendingCap.delete(p.id); render(); } else b.disabled = false; } }, 'Lưu caption'),
    h('button', { onclick: () => { pendingCap.delete(p.id); render(); } }, 'Giữ caption cũ'));
  const typed = (e) => {
    cnt.textContent = `${e.target.value.length}/2200`; if (!mv) return;
    e.target.value === p.caption ? pendingCap.delete(p.id) : pendingCap.set(p.id, e.target.value); saveCap.hidden = !pendingCap.has(p.id);
  };
  return h('article', { class: 'post' + (sel.has(p.id) ? ' sel' : ''), 'data-id': p.id },
    h('input', { type: 'checkbox', checked: sel.has(p.id), 'aria-label': 'Chọn ' + p.name, onchange: (e) => { e.target.checked ? sel.add(p.id) : sel.delete(p.id); render(); } }),
    h('button', { class: 'thumb', style: thumb(p), 'aria-label': 'Xem ' + p.name, onclick: () => preview(p) }, h('span', {}, Math.round(p.duration) + 's')),
    h('div', {}, h('textarea', { rows: 4, maxLength: 2200, value: text, disabled: !ed && !mv, 'aria-label': 'Caption', placeholder: p.auto ? 'Đang nghe video để viết caption…' : 'Caption và hashtag', oninput: typed, onchange: (e) => { if (!mv) upd({ caption: e.target.value }); } }),
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', { class: 'small mute' }, p.name), cnt), saveCap),
    h('div', { class: 'stack' },
      h('select', { disabled: !ed && !mv, 'aria-label': 'Kênh', onchange: (e) => { const cid = Number(e.target.value); mv ? cid !== p.channel_id && channelDlg(p, chan(cid)) : upd({ channel_id: cid }); } }, S.channels.map((c) => h('option', { value: c.id, selected: c.id === p.channel_id }, c.name))),
      h('select', { disabled: !ed, 'aria-label': 'Sản phẩm', onchange: (e) => upd({ product_id: Number(e.target.value) || null }) }, h('option', { value: '' }, 'Chưa chọn sản phẩm'), S.products.map((x) => h('option', { value: x.id, selected: x.id === p.product_id }, x.name)))),
    h('div', { class: 'stack' }, d, t, mv && save, h('span', { class: 'tag ' + (p.auto ? 'sending' : p.status) }, label(p)), p.error && h('span', { class: 'small err' }, p.error),
      EDIT.includes(p.status) && !p.auto && S.products.find((x) => x.id === p.product_id)?.kind === 'music' && h('span', { class: 'small mute' }, 'Chỉ có nhạc. Nếu là video sản phẩm, hãy chọn lại sản phẩm.'),
      p.url && h('a', { href: /^https:\/\//.test(p.url) ? p.url : '#', target: '_blank', rel: 'noopener' }, 'Xem trên TikTok'),
      p.status === 'unknown' && h('button', { onclick: () => resolveDlg(p) }, 'Xử lý')));
}
function scheduleDlg(ids) {
  const i = h('input', { type: 'date', value: day(Date.now()), min: day(Date.now()) });
  dialog(h('h2', {}, `Tự xếp lịch ${ids.length} bài`), h('p', { class: 'mute' }, 'Mỗi bài vào khung giờ trống gần nhất của kênh. Đổi khung giờ ở mục Kênh.'),
    h('ul', {}, S.channels.map((c) => h('li', {}, `${c.name}: ${c.slots.join(', ')}`))), h('label', { class: 'f' }, 'Bắt đầu từ ngày', i),
    h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'main', onclick: async () => { closeDlg(); if (await act('/api/posts/autoschedule', { ids, startDay: i.value }, (r) => r.count ? `Đã xếp ${r.count} bài, từ ${dm(r.from)} đến ${dm(r.to)}.` : 'Không xếp được bài nào.')) { weekStart = null; } } }, 'Xếp lịch'), cancelBtn()));
}
function pasteDlg(ids) {
  const ta = h('textarea', { rows: 12, placeholder: 'Caption 1 #hashtag\n\nCaption 2 #hashtag' });
  const ordered = S.posts.filter((p) => ids.includes(p.id)).map((p) => p.id);
  dialog(h('h2', {}, 'Dán caption hàng loạt'), h('p', { class: 'mute' }, `Cách mỗi caption bằng một dòng trống. Web gán lần lượt từ trên xuống cho ${ids.length} bài đã chọn.`), ta,
    h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'main', onclick: () => { const captions = ta.value.split(/\r?\n\s*\r?\n/).map((x) => x.trim()).filter(Boolean); if (!captions.length) return toast('Chưa có caption nào.', true); closeDlg(); act('/api/posts/captions', { ids: ordered, captions }, `Đã gán ${Math.min(captions.length, ids.length)} caption.`); } }, 'Gán caption'), cancelBtn()));
}
function deleteDlg(ids) {
  dialog(h('h2', {}, `Xóa ${ids.length} bài khỏi web?`), h('p', {}, 'Bản sao video trong web cũng bị xóa. Video gốc của bạn và bài đã có trên TikTok không bị ảnh hưởng.'),
    h('div', { class: 'row' }, h('button', { class: 'bad', onclick: () => { closeDlg(); act('/api/posts/delete', { ids }, 'Đã xóa.'); } }, 'Xóa'), cancelBtn()));
}
function resolveDlg(p) {
  dialog(h('h2', {}, 'Chưa rõ bài đã được hẹn hay chưa'), h('p', {}, 'Mạng bị ngắt lúc đang gửi. Bấm Gửi lại an toàn: nếu Zernio đã nhận bài trong 24 giờ qua, bài sẽ không bị tạo hai lần.'),
    h('p', {}, 'Nếu bạn đã mở Zernio và chắc chắn không có bài này, hãy đưa bài về Nháp.'),
    h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => { closeDlg(); sendDlg([p]); } }, 'Gửi lại an toàn'), h('button', { onclick: () => { closeDlg(); act('/api/posts/resolve', { ids: [p.id] }, 'Đã đưa về Nháp.'); } }, 'Không có, đưa về Nháp'), cancelBtn()));
}
/** Các lựa chọn TikTok bắt buộc người đăng tự xác nhận. read() trả null nếu còn thiếu. */
function sendForm() {
  const box = (on = false) => h('input', { type: 'checkbox', checked: on });
  const o = { comment: box(memo.comment), duet: box(memo.duet), stitch: box(memo.stitch), ai: box() }, ok = box();
  const com = h('select', {}, h('option', { value: '' }, 'Hãy chọn'), h('option', { value: 'none' }, 'Không quảng bá'), h('option', { value: 'brand_organic' }, 'Quảng bá cho chính tôi'), h('option', { value: 'brand_content' }, 'Quảng bá cho bên khác, có hoa hồng hoặc trả phí'));
  const el = h('div', { class: 'stack' }, h('label', { class: 'c' }, o.comment, 'Cho phép bình luận'), h('label', { class: 'c' }, o.duet, 'Cho phép Duet'), h('label', { class: 'c' }, o.stitch, 'Cho phép Stitch'), h('label', { class: 'c' }, o.ai, 'Video có nội dung do AI tạo'),
    h('label', { class: 'f' }, 'Nội dung quảng bá', com),
    h('label', { class: 'c' }, ok, h('span', {}, 'Tôi đã xem các video này, đồng ý gửi lên TikTok và đồng ý với ', h('a', { href: 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en', target: '_blank', rel: 'noopener' }, 'Xác nhận sử dụng nhạc'), ' của TikTok.')));
  const read = () => {
    if (!com.value) return toast('Hãy chọn mục Nội dung quảng bá.', true), null; if (!ok.checked) return toast('Hãy đánh dấu ô đồng ý trước khi gửi.', true), null;
    keep({ comment: o.comment.checked, duet: o.duet.checked, stitch: o.stitch.checked });
    return { consent: true, options: { ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.checked])), commercial: com.value } };
  };
  return { el, read };
}
function channelDlg(p, c) {
  const from = chan(p.channel_id), at = `${hm(p.scheduled_at)} ngày ${dm(day(p.scheduled_at))}`, f = c.account_id && sendForm();
  const run = async () => {
    const extra = f ? f.read() : { unschedule: true }; if (!extra) return;
    closeDlg();
    await act('/api/posts/rechannel', { id: p.id, channel_id: c.id, ...extra }, (r) => r.scheduled ? `Đã chuyển sang ${c.name}, giờ đăng giữ nguyên.` : `Đã hủy lịch và chuyển sang ${c.name}. Bài nằm ở mục Cần làm.`);
  };
  const d = dialog(h('h2', {}, `Chuyển từ ${from.name} sang ${c.name}?`),
    h('p', {}, f ? `Bài sẽ đăng lên @${c.username} lúc ${at}, không đăng lên ${from.name} nữa.` : `${c.name} chưa nối Zernio nên web không tự đăng được. Nếu chuyển, lịch ở ${from.name} bị hủy, bài về mục Cần làm của ${c.name} và giữ giờ ${at}.`),
    f ? h('p', { class: 'mute' }, 'Zernio cần bạn chọn lại các mục này khi đổi kênh.') : h('p', { class: 'mute' }, 'Sau đó bạn nối kênh ở mục Kênh rồi gửi lịch, hoặc đăng qua mục Hẹn tay.'),
    f && f.el, h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'main', onclick: run }, f ? 'Chuyển kênh' : 'Hủy lịch và chuyển'), h('button', { onclick: closeDlg }, 'Giữ kênh cũ')));
  d.onclose = () => { d.replaceChildren(); render(); }; // trả ô chọn về kênh thật
}
function sendDlg(posts) {
  const auto = posts.filter((p) => chan(p.channel_id).account_id), man = posts.length - auto.length;
  if (!auto.length) return dialog(h('h2', {}, 'Các kênh này chưa nối Zernio'), h('p', {}, 'Nối kênh ở mục Kênh để web tự đăng, hoặc dùng mục Hẹn tay.'), h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => { closeDlg(); go('settings'); } }, 'Nối kênh'), h('button', { onclick: () => { closeDlg(); go('manual'); } }, 'Hẹn tay'), cancelBtn()));
  const f = sendForm();
  dialog(h('h2', {}, `Gửi ${auto.length} bài để tự đăng công khai`),
    h('ul', {}, S.channels.filter((c) => auto.some((p) => p.channel_id === c.id)).map((c) => h('li', {}, `${c.name} (@${c.username}): ${auto.filter((p) => p.channel_id === c.id).length} bài`))),
    man > 0 && h('p', { class: 'mute' }, `${man} bài thuộc kênh chưa nối sẽ được bỏ qua, hãy làm ở mục Hẹn tay.`),
    f.el,
    h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'main', onclick: async () => {
      const extra = f.read(); if (!extra) return; closeDlg(); sel.clear();
      const r = await act('/api/posts/send', { ids: auto.map((p) => p.id), ...extra }, (r) => r.queued ? `Đang gửi ${r.queued} bài. Hãy để web mở đến khi gửi xong.` : 'Không có bài nào được gửi.');
      if (r?.errors.length) toast(r.errors.slice(0, 6).join('\n'), true); } }, 'Gửi lịch'), cancelBtn()));
}

// ---------- Màn Lịch ----------
let dragId = null;
const dropOn = (el, fn) => { el.ondragover = (e) => { if (dragId) { e.preventDefault(); el.classList.add('over'); } }; el.ondragleave = () => el.classList.remove('over'); el.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); const p = S.posts.find((x) => x.id === dragId); dragId = null; if (p) fn(p); }; return el; };
function eventCard(p) {
  const ed = EDIT.includes(p.status) || movable(p), c = chan(p.channel_id);
  return h('div', { class: 'ev', draggable: String(ed), style: `--c:${c.color}`, title: ed ? 'Kéo để đổi giờ' : 'Bài này không đổi giờ được nữa', ondragstart: () => { dragId = p.id; }, ondragend: () => { dragId = null; }, ondblclick: () => preview(p) },
    h('div', { class: 'pic', style: thumb(p) }), h('div', {}, h('b', {}, p.scheduled_at ? hm(p.scheduled_at) + ' ' : ''), h('span', { class: 'mute' }, label(p)), h('div', { class: 't' }, p.caption || p.name)));
}
function calendarView() {
  const today = day(Date.now());
  weekStart ??= (() => { const n = new Date(today + 'T00:00:00Z').getUTCDay(); return day(toMs(today, '00:00') - ((n + 6) % 7) * DAY); })();
  const days = [...Array(7)].map((_, i) => day(toMs(weekStart, '00:00') + i * DAY));
  const shift = (n) => { weekStart = day(toMs(weekStart, '00:00') + n * 7 * DAY); render(); };
  const move = (p, ms, cid) => { if (cid && cid !== p.channel_id) return toast(`Bài này thuộc ${chan(p.channel_id).name}. Hãy thả vào khung giờ của kênh đó.`, true); if (ms === p.scheduled_at) return; if (ms < Date.now() + LEAD) return toast('Giờ mới phải cách hiện tại ít nhất 5 phút.', true); if (p.status === 'scheduled') return reschedule(p, ms); act('/api/posts/update', { ids: [p.id], scheduled_at: ms }); };
  const wait = S.posts.filter((p) => !p.scheduled_at && EDIT.includes(p.status));
  return [h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { onclick: () => shift(-1) }, 'Tuần trước'), h('button', { onclick: () => { weekStart = null; render(); } }, 'Tuần này'), h('button', { onclick: () => shift(1) }, 'Tuần sau'),
      h('b', {}, `${dm(days[0])} đến ${dm(days[6])}`), S.channels.map((c) => h('span', { style: `--c:${c.color}` }, h('i', { class: 'dot' }), c.name))),
    wait.length > 0 && h('div', { class: 'card' }, h('p', { class: 'mute' }, `${wait.length} bài chưa có giờ. Kéo xuống lịch bên dưới.`), h('div', { class: 'waiting' }, wait.map(eventCard))),
    h('div', { class: 'week' }, days.map((d) => {
      const ps = S.posts.filter((p) => p.scheduled_at && day(p.scheduled_at) === d);
      const items = ps.map((p) => [p.scheduled_at, eventCard(p)]);
      for (const c of S.channels) for (const s of c.slots) { const ms = toMs(d, s); if (ms > Date.now() && !ps.some((p) => p.channel_id === c.id && p.scheduled_at === ms)) items.push([ms, dropOn(h('div', { class: 'slot', style: `--c:${c.color}` }, `${s} trống`), (p) => move(p, ms, c.id))]); }
      items.sort((a, b) => a[0] - b[0]);
      return dropOn(h('section', { class: 'day' + (d === today ? ' today' : d < today ? ' past' : '') }, h('h3', {}, `${wd(d)} ${dm(d)}`, h('span', { class: 'mute' }, ps.length ? `${ps.length} bài` : '')), items.map((x) => x[1])), (p) => move(p, toMs(d, p.scheduled_at ? hm(p.scheduled_at) : '19:00')));
    }))];
}

// ---------- Màn Hẹn tay ----------
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Đã chép caption.'); } catch { toast('Trình duyệt chặn chép. Hãy bôi đen caption để chép.', true); } }
function manualView() {
  const chs = S.channels.filter((c) => !c.account_id);
  return [h('div', { class: 'card' }, h('h2', {}, 'Dành cho kênh không nối Zernio, bao nhiêu kênh cũng miễn phí'), h('p', { class: 'mute', style: 'margin:0' }, 'Web mở thư mục có video đánh số theo thứ tự giờ đăng. Bạn đưa video vào TikTok Studio, dán caption, đặt giờ rồi bấm Đã hẹn.')),
    !chs.length && h('div', { class: 'empty' }, 'Tất cả các kênh đã nối Zernio nên không cần hẹn tay.'),
    chs.map((c) => {
      const ps = S.posts.filter((p) => p.channel_id === c.id && EDIT.includes(p.status) && p.scheduled_at > Date.now()).sort((a, b) => a.scheduled_at - b.scheduled_at);
      return h('section', { class: 'card', style: `--c:${c.color}` }, h('div', { class: 'row', style: 'margin-bottom:10px' }, h('h2', {}, h('i', { class: 'dot' }), c.name), h('span', { class: 'mute' }, `${ps.length} bài chờ hẹn`),
        ps.length > 0 && [h('button', { class: 'main', onclick: () => act('/api/export', { channel_id: c.id }, (r) => `Đã mở thư mục ${r.count} video.`) }, 'Mở thư mục video'), h('a', { class: 'btn', href: 'https://www.tiktok.com/tiktokstudio/upload', target: '_blank', rel: 'noopener' }, 'Mở TikTok Studio')]),
        ps.length ? ps.map((p, i) => h('div', { class: 'post', style: 'grid-template-columns:72px 1fr auto' }, h('button', { class: 'thumb', style: thumb(p), 'aria-label': 'Xem ' + p.name, onclick: () => preview(p) }),
          h('div', {}, h('b', {}, `Video ${String(i + 1).padStart(2, '0')}: ${hm(p.scheduled_at)}, ${wd(day(p.scheduled_at))} ${dm(day(p.scheduled_at))}`), h('pre', {}, p.caption)),
          h('div', { class: 'stack' }, h('button', { onclick: () => copy(p.caption) }, 'Chép caption'), h('button', { onclick: () => act('/api/posts/manual', { ids: [p.id] }, 'Đã đánh dấu.') }, 'Đã hẹn')))) : h('p', { class: 'mute' }, 'Chưa có bài nào đã xếp giờ. Vào mục Video, chọn bài rồi bấm Tự xếp lịch.'));
    })];
}

// ---------- Màn Mẫu caption ----------
function productsView() {
  const p = prodId === 0 ? { name: '', match: '', heard: '', hooks: '', ctas: S.products[0]?.ctas ?? '', fixed_tags: '', pool_tags: '' } : S.products.find((x) => x.id === prodId) ?? S.products[0];
  if (p?.id) prodId = p.id;
  const f = {}; const fld = (k, label, rows) => h('label', { class: 'f' }, label, f[k] = rows ? h('textarea', { rows, value: p[k] ?? '' }) : h('input', { value: p[k] ?? '' }));
  return [h('div', { class: 'row', style: 'margin-bottom:12px' }, S.products.map((x) => h('button', { style: x.id === p?.id ? 'border-color:var(--main);color:var(--main);font-weight:600' : '', onclick: () => { prodId = x.id; render(); } }, x.name)), h('button', { onclick: () => { prodId = 0; render(); } }, 'Thêm sản phẩm')),
    p && h('div', { class: 'card stack' }, h('p', { class: 'mute', style: 'margin:0' }, 'Mỗi caption gồm một câu mở, một câu kết và khoảng 5 hashtag. Web ưu tiên câu ít dùng nhất.'),
      fld('name', 'Tên sản phẩm'),
      p.kind === 'music' ? h('p', { class: 'mute', style: 'margin:0' }, 'Web dùng mẫu này khi video chỉ có nhạc, không có lời nói.') : p.kind === 'other' ? h('p', { class: 'mute', style: 'margin:0' }, 'Web dùng mẫu này khi nghe có lời nhưng không nhận ra sản phẩm nào.') :
        h('div', { class: 'grid2' }, fld('heard', 'Từ hay được nói trong video, cách nhau bằng dấu phẩy'), fld('match', 'Từ khóa trong tên thư mục, cách nhau bằng dấu phẩy')),
      h('div', { class: 'grid2' }, fld('hooks', 'Câu mở, mỗi dòng một câu', 13), fld('ctas', 'Câu kết, mỗi dòng một câu', 13)),
      h('div', { class: 'grid2' }, fld('fixed_tags', 'Hashtag luôn có', 2), fld('pool_tags', 'Hashtag xoay vòng', 2)),
      h('div', { class: 'row' }, h('button', { class: 'main', onclick: async () => { const r = await act('/api/products/save', { id: p.id, ...Object.fromEntries(Object.entries(f).map(([k, e]) => [k, e.value])) }, 'Đã lưu.'); if (r) { prodId = r.id; render(); } } }, 'Lưu'),
        p.id && !['music', 'other'].includes(p.kind) && h('button', { class: 'bad', onclick: () => dialog(h('h2', {}, `Xóa mẫu caption của ${p.name}?`), h('p', {}, 'Các bài đã có caption vẫn giữ nguyên.'), h('div', { class: 'row' }, h('button', { class: 'bad', onclick: () => { closeDlg(); prodId = null; act('/api/products/delete', { id: p.id }, 'Đã xóa.'); } }, 'Xóa'), cancelBtn())) }, 'Xóa')))];
}

// ---------- Màn Kênh ----------
const PALETTE = ['#0f766e', '#c2410c', '#6d28d9', '#1d4ed8', '#be185d', '#4d7c0f'];
function settingsView() {
  const key = h('input', { type: 'password', autocomplete: 'off', placeholder: S.hasKey ? 'Đã lưu khóa, dán khóa mới để thay' : 'Dán khóa API Zernio', style: 'width:340px', 'aria-label': 'Khóa Zernio' });
  const save = async (k) => { try { accounts = (await call('POST', '/api/key', { key: k })).accounts; toast(k ? `Đã kết nối, thấy ${accounts.length} tài khoản TikTok.` : 'Đã xóa khóa.'); await refresh(); } catch (e) { toast(e.message, true); } };
  return [h('div', { class: 'card' }, h('h2', {}, 'Tự động đăng bằng Zernio'), h('p', { class: 'mute' }, 'Theo bảng giá của Zernio (xem ngày 30/12/2026), 2 kênh đầu miễn phí và không cần thẻ. Kênh thứ 3 trở đi có thể để hẹn tay, không mất phí.'),
      h('ol', {}, h('li', {}, 'Tạo tài khoản tại ', h('a', { href: 'https://zernio.com', target: '_blank', rel: 'noopener' }, 'zernio.com'), ' và kết nối kênh TikTok.'), h('li', {}, 'Tạo khóa API trên Zernio, dán vào đây. Khóa chỉ lưu trên máy này.'), h('li', {}, 'Chọn tài khoản TikTok cho từng kênh bên dưới.')),
      h('div', { class: 'row' }, key, h('button', { class: 'main', onclick: () => key.value.trim() ? save(key.value.trim()) : toast('Hãy dán khóa trước.', true) }, 'Kết nối'),
        S.hasKey && [h('button', { onclick: async () => { try { accounts = (await call('GET', '/api/accounts')).accounts; toast(`Thấy ${accounts.length} tài khoản TikTok.`); render(); } catch (e) { toast(e.message, true); } } }, 'Tải lại tài khoản'), h('button', { class: 'bad', onclick: () => save('') }, 'Xóa khóa')])),
    [...S.channels, { name: '', slots: ['11:30', '19:30'], color: PALETTE[S.channels.length % PALETTE.length] }].map((c) => {
      const name = h('input', { value: c.name, placeholder: 'Tên kênh' }), color = h('input', { type: 'color', value: c.color, style: 'height:36px;padding:3px' }), slots = h('input', { value: c.slots.join(', ') });
      const list = accounts ?? []; const opts = c.account_id && !list.some((a) => a.id === c.account_id) ? [{ id: c.account_id, username: c.username }, ...list] : list;
      const acc = h('select', {}, h('option', { value: '' }, 'Hẹn tay, không nối'), opts.map((a) => h('option', { value: a.id, selected: a.id === c.account_id }, '@' + a.username + (a.needsReconnection ? ' (cần nối lại)' : ''))));
      return h('section', { class: 'card' }, h('h2', {}, c.id ? c.name : 'Thêm kênh mới'), h('div', { class: 'grid2' }, h('label', { class: 'f' }, 'Tên kênh', name), h('label', { class: 'f' }, 'Tài khoản TikTok', acc), h('label', { class: 'f' }, `Khung giờ đăng mỗi ngày`, slots), h('label', { class: 'f' }, 'Màu trên lịch', color)),
        h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: c.id ? 'main' : '', onclick: () => act('/api/channels/save', { id: c.id, name: name.value, color: color.value, slots: slots.value.split(/[,\s]+/).filter(Boolean).map((s) => s.replace(/^(\d):/, '0$1:')), account_id: acc.value, username: opts.find((a) => a.id === acc.value)?.username }, 'Đã lưu kênh.') }, c.id ? 'Lưu' : 'Thêm kênh'),
          c.id && h('button', { class: 'bad', onclick: () => act('/api/channels/delete', { id: c.id }, 'Đã xóa kênh.') }, 'Xóa kênh')));
    })];
}

const VIEWS = { videos: videosView, calendar: calendarView, manual: manualView, products: productsView, settings: settingsView };
function render() {
  if (!VIEWS[tab]) tab = 'videos';
  for (const b of $('#tabs').children) { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'); }
  const main = $('#main'), view = tab === 'videos' ? tab + filter : tab, same = view === shown, y = scrollY, back = same && focusMark(main), side = same ? ['.week', '.waiting'].map((q) => [q, $(q, main)?.scrollLeft]) : [];
  const next = VIEWS[tab]().flat(3).filter(Boolean), stay = new Set(next);
  // Thêm phần mới trước, bỏ phần cũ sau: trang không bao giờ bị ngắn đi giữa chừng nên không mất chỗ đang cuộn.
  let at = main.firstChild;
  for (const n of next) { while (at && at !== n && !stay.has(at)) at = at.nextSibling; if (at === n) at = at.nextSibling; else main.insertBefore(n, at); }
  for (const n of [...main.childNodes]) if (!stay.has(n)) n.remove();
  shown = view; if (rows.size > S.posts.length) { const ids = new Set(S.posts.map((p) => p.id)); for (const id of rows.keys()) if (!ids.has(id)) rows.delete(id); }
  for (const [q, x] of side) if (x && $(q, main)) $(q, main).scrollLeft = x;
  if (back) back(); if (same) { if (scrollY !== y) scrollTo(0, y); } else if (tab !== lastTab) scrollTo(0, 0);
  lastTab = tab;
}
let shown = null, lastTab = null;
/** Nhớ ô chọn hoặc nút đang dùng để trả con trỏ bàn phím về đúng chỗ sau khi vẽ lại. */
function focusMark(main) {
  const a = document.activeElement; if (!main.contains(a) || !a.matches('select,button,input[type=checkbox]')) return null;
  const all = (el) => [...el.querySelectorAll('select,button,input[type=checkbox]')], name = (el) => el.getAttribute('aria-label') ?? el.textContent;
  const id = a.closest('.post')?.dataset.id, i = all(main).indexOf(a), key = name(a);
  return () => {
    if (a.isConnected) return;
    const post = id && main.querySelector(`.post[data-id="${id}"]`), el = id ? post && all(post).find((x) => name(x) === key) : all(main)[i];
    if (el && el.tagName === a.tagName) el.focus({ preventScroll: true });
  };
}
function go(t) { tab = t; history.replaceState(null, '', '#' + t); render(); if (t === 'settings' && S.hasKey && !accounts) call('GET', '/api/accounts').then((r) => { accounts = r.accounts; if (tab === 'settings') render(); }).catch((e) => toast(e.message, true)); }
$('#tabs').onclick = (e) => { if (e.target.dataset.tab) go(e.target.dataset.tab); };
// Thả file ở bất cứ đâu trên trang đều được nhận, tránh việc trình duyệt mở video đè lên web.
const isFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (isFiles(e)) { e.preventDefault(); $('.drop')?.classList.add('over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('.drop')?.classList.remove('over'); });
addEventListener('drop', async (e) => { if (!isFiles(e)) return; e.preventDefault(); $('.drop')?.classList.remove('over'); const f = await filesFrom(e.dataTransfer); if (tab !== 'videos') go('videos'); addFiles(f); });
if (new URLSearchParams(location.search).has('app')) addEventListener('click', (e) => {
  const a = e.target.closest?.('a[target=_blank]'); if (!a) return;
  e.preventDefault(); call('POST', '/api/open', { url: a.href }).catch((x) => toast(x.message, true));
});
addEventListener('beforeunload', (e) => { if (up) e.preventDefault(); });
// Tự làm mới khi không ai đang gõ, kéo hoặc mở hộp thoại.
let last = 0;
setInterval(() => {
  const busy = up || dragId || $('#dlg').open || document.activeElement?.matches('input:not([type=checkbox]),textarea,select:not(.post select)') || ['products', 'settings'].includes(tab);
  if (!busy && Date.now() - last > (S.sending || S.posts.some((p) => p.auto) ? 2000 : S.posts.some(due) ? 5000 : 20000)) { last = Date.now(); refresh().catch(() => {}); }
}, 1000);
refresh().then(() => go(tab)).catch((e) => toast(e.message, true));
