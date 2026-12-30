export const lines = (s) => String(s ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

export function parseTags(s) {
  const seen = new Set();
  return String(s ?? '').split(/[\s,]+/).map((t) => t.replace(/^#+/, '')).filter(Boolean)
    .filter((t) => { const k = t.toLowerCase(); return seen.has(k) ? false : seen.add(k); })
    .map((t) => '#' + t);
}

const count = (texts, needle) => texts.reduce((n, t) => n + (t.includes(needle) ? 1 : 0), 0);
/** Lấy câu ít được dùng nhất; bằng nhau thì theo thứ tự trong danh sách. */
const leastUsed = (list, texts) => {
  let best = null, min = Infinity;
  for (const x of list) { const c = count(texts, x); if (c < min) { min = c; best = x; } }
  return best;
};

/** Ghép câu mở + câu kết + hashtag, ưu tiên câu chưa dùng, tránh trùng caption đã có. */
export function makeCaption(product, used = [], tagCount = 5, opening = '') {
  if (!product) return '';
  const hooks = lines(product.hooks), ctas = lines(product.ctas);
  const fixed = parseTags(product.fixed_tags);
  const pool = parseTags(product.pool_tags).filter((t) => !fixed.some((f) => f.toLowerCase() === t.toLowerCase()));
  const hook = opening || (leastUsed(hooks, used) ?? '');
  const withHook = hook ? used.filter((u) => u.includes(hook)) : used;
  const minUse = Math.min(...ctas.map((c) => count(withHook, c)));
  const cta = leastUsed(ctas.filter((c) => count(withHook, c) === minUse), used) ?? '';
  const need = Math.max(0, tagCount - fixed.length);
  const off = pool.length ? used.length % pool.length : 0;
  const tags = [...fixed, ...[...pool.slice(off), ...pool.slice(0, off)].slice(0, need)];
  return [[hook, cta].filter(Boolean).join(' '), tags.join(' ')].filter(Boolean).join('\n').slice(0, 2200);
}
