// Mọi giờ trong web đều là giờ Việt Nam (+07:00, không đổi mùa).
const VN = 7 * 3600e3;
export const DAY = 24 * 3600e3;
export const dayOf = (ms) => new Date(ms + VN).toISOString().slice(0, 10);
export const timeOf = (ms) => new Date(ms + VN).toISOString().slice(11, 16);
export const toMs = (day, hm) => Date.parse(`${day}T${hm}:00+07:00`);

/** Xếp từng bài vào khung giờ trống gần nhất của đúng kênh. Trả về Map(postId -> ms). */
export function autoSchedule({ posts, slotsByChannel, taken, startDay, now, leadMs = 15 * 60e3 }) {
  const used = new Map();
  for (const t of taken) {
    if (!used.has(t.channel_id)) used.set(t.channel_id, new Set());
    used.get(t.channel_id).add(t.scheduled_at);
  }
  const out = new Map();
  const base = toMs(startDay, '00:00');
  for (const p of posts) {
    const slots = [...(slotsByChannel.get(p.channel_id) ?? [])].sort();
    if (!slots.length) continue;
    const busy = used.get(p.channel_id) ?? new Set();
    used.set(p.channel_id, busy);
    search: for (let d = 0; d < 365; d++) {
      for (const hm of slots) {
        const ms = toMs(dayOf(base + d * DAY), hm);
        if (ms < now + leadMs || busy.has(ms)) continue;
        busy.add(ms);
        out.set(p.id, ms);
        break search;
      }
    }
  }
  return out;
}
