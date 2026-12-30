// Từ lời nghe được, đoán video nói về sản phẩm nào và lấy câu mở đầu làm caption.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';

const low = (s) => ` ${String(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
// Những câu Whisper hay tự bịa ra khi chỉ có nhạc.
const GHOST = /subscribe|đăng ký kênh|ghiền mì gõ|hẹn gặp lại các bạn|cảm ơn các bạn đã (theo dõi|xem)|không bỏ lỡ những video/i;

// Những từ bộ nghe hay viết sai trong video bán hàng.
const FIX = [[/trà gót/gi, 'chà gót'], [/bút gel daily/gi, 'bút gel Deli'], [/ô m[ểẹẻ](?!\p{L})/giu, 'Ô Mễ'], [/top da|tốp da|tốt da/gi, 'Topgia'], [/xin nhật/gi, 'sinh nhật'], [/sắp vở/gi, 'xấp vở'], [/mỏi dã/gi, 'mỏi giã'], [/bắt quả tan(?!\p{L})/giu, 'bắt quả tang']];
const fix = (t) => FIX.reduce((x, [a, b]) => x.replace(a, b), t);

export function realSpeech(segments) {
  return segments.filter((s) => s.text && s.ns < 0.6 && s.lp > -1 && !GHOST.test(s.text)).map((s) => ({ ...s, text: fix(s.text) }));
}

export function detect(segments, products) {
  const segs = realSpeech(segments), text = low(segs.map((s) => s.text).join(' '));
  let best = null, top = 1; // một chữ lẻ chưa đủ, vì có thể chỉ là lời bài hát
  for (const p of products.filter((x) => x.kind === 'product')) {
    // Cụm nhiều chữ đáng tin hơn một chữ đơn.
    const score = (p.heard ?? '').split(',').map((k) => low(k)).filter((k) => k.trim())
      .reduce((n, k) => n + (text.split(k).length - 1) * k.trim().split(' ').length, 0);
    if (score > top) { top = score; best = p; }
  }
  if (best) return { product: best, hook: openingLine(segs) };
  // Không lấy lời nghe được làm caption: có thể đó là lời bài hát.
  return { product: products.find((p) => p.kind === (text.trim() ? 'other' : 'music')) ?? null, hook: '' };
}

export function openingLine(segs) {
  if (!segs.length || segs[0].lp < -0.6) return '';
  // Có video bộ nghe không trả về dấu câu, khi đó mỗi đoạn nói được coi là một câu.
  const parts = segs.map((s) => (/[.!?…,;:]$/.test(s.text) ? s.text : s.text + '.')).join(' ').match(/[^.!?…]+[.!?…]*/g) ?? [];
  let out = '';
  for (const x of parts) {
    const next = (out + ' ' + x.trim()).trim();
    if (next.length > 120) break;
    out = next;
    if (out.length >= 45) break;
  }
  out = out.replace(/^(à|hà|ờ|ừ|ha ha|haha)[,!. ]+/i, '');
  return out.length >= 12 ? out[0].toUpperCase() + out.slice(1) : '';
}

/** Giữ một tiến trình Python nghe lần lượt từng video; rảnh 1 phút thì tắt để trả lại bộ nhớ card đồ họa. */
export class Listener {
  constructor(onResult) { this.onResult = onResult; this.jobs = []; this.proc = null; this.current = null; this.timer = null; this.fatal = ''; }
  add(job) { this.jobs.push(job); this.next(); }
  next() {
    if (this.current) return;
    clearTimeout(this.timer);
    if (!this.jobs.length) { if (this.proc) this.timer = setTimeout(() => this.stop(), 60e3).unref(); return; }
    this.current = this.jobs.shift();
    if (this.fatal) return this.finish({ error: this.fatal });
    if (!this.proc) this.start();
    this.proc.stdin.write(JSON.stringify({ id: this.current.id, file: this.current.file }) + '\n');
  }
  start() {
    const p = this.proc = spawn(process.env.PYTHON ?? 'python', [process.env.NGHE_SCRIPT ?? path.join(import.meta.dirname, 'nghe.py')], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const died = (why) => { if (this.proc !== p) return; this.proc = null; if (this.current) this.finish({ error: why }); };
    p.stdin.on('error', () => {});
    p.on('error', () => { this.fatal = 'Máy chưa cài Python'; died(this.fatal); });
    p.on('close', () => died(this.fatal || 'Bộ nghe dừng giữa chừng'));
    createInterface({ input: p.stdout }).on('line', (l) => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (m.fatal) this.fatal = m.fatal;
      else if (this.current && m.id === this.current.id) this.finish(m);
    });
  }
  finish(m) { const j = this.current; this.current = null; try { this.onResult(j.id, m); } catch (e) { console.error('Nhận nội dung lỗi:', e); } this.next(); }
  stop() { const p = this.proc; this.proc = null; p?.stdin.end(); }
}
