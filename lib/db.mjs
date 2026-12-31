import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { PRODUCTS, OLD } from './seed.mjs';

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
  CREATE TABLE IF NOT EXISTS channels(id INTEGER PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, slots TEXT NOT NULL, account_id TEXT, username TEXT);
  CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT NOT NULL, match TEXT, hooks TEXT, ctas TEXT, fixed_tags TEXT, pool_tags TEXT, heard TEXT, kind TEXT NOT NULL DEFAULT 'product');
  CREATE TABLE IF NOT EXISTS videos(id INTEGER PRIMARY KEY, name TEXT NOT NULL, file TEXT NOT NULL, hash TEXT UNIQUE, size INTEGER, duration REAL, remote_url TEXT, remote_at INTEGER, segments TEXT);
  CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, video_id INTEGER NOT NULL REFERENCES videos(id), channel_id INTEGER NOT NULL REFERENCES channels(id),
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL, caption TEXT NOT NULL DEFAULT '', scheduled_at INTEGER, ord REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft', error TEXT, remote_id TEXT, url TEXT, idem_key TEXT, body TEXT, body_at INTEGER, auto INTEGER NOT NULL DEFAULT 0);`);
  // Nâng cấp dữ liệu của bản trước.
  const has = (t, c) => db.prepare(`SELECT 1 FROM pragma_table_info(?) WHERE name=?`).get(t, c);
  if (!has('products', 'heard')) db.exec(`ALTER TABLE products ADD COLUMN heard TEXT; ALTER TABLE products ADD COLUMN kind TEXT NOT NULL DEFAULT 'product'`);
  if (!has('videos', 'segments')) db.exec('ALTER TABLE videos ADD COLUMN segments TEXT');
  if (!has('posts', 'auto')) db.exec('ALTER TABLE posts ADD COLUMN auto INTEGER NOT NULL DEFAULT 0');
  if (!db.prepare('SELECT 1 FROM channels').get()) {
    const c = db.prepare('INSERT INTO channels(name,color,slots) VALUES(?,?,?)');
    c.run('Kênh 1', '#0f766e', JSON.stringify(['07:00', '11:30', '17:30', '19:30', '21:30']));
    c.run('Kênh 2', '#c2410c', JSON.stringify(['08:00', '12:00', '18:00', '20:00', '22:00']));
  }
  if (!db.prepare(`SELECT 1 FROM products WHERE kind='other'`).get()) {
    const p = db.prepare('INSERT INTO products(name,match,hooks,ctas,fixed_tags,pool_tags,heard,kind) VALUES(?,?,?,?,?,?,?,?)');
    for (const x of PRODUCTS) {
      if (db.prepare('SELECT 1 FROM products WHERE name=?').get(x.name)) db.prepare('UPDATE products SET heard=?,kind=? WHERE name=?').run(x.heard, x.kind, x.name);
      else p.run(x.name, x.match, x.hooks, x.ctas, x.fixed_tags, x.pool_tags, x.heard, x.kind);
    }
  }
  const clean = (t) => String(t ?? '').replace(/\r\n/g, '\n').trim();
  for (const o of OLD) for (const row of db.prepare('SELECT * FROM products WHERE kind=?').all(o.kind)) {
    const cur = clean(row[o.field]), same = o.sha ? createHash('sha256').update(cur).digest('hex') === o.sha : cur === o.text;
    if (same) db.prepare(`UPDATE products SET ${o.field}=? WHERE id=?`).run(PRODUCTS.find((p) => p.kind === o.kind)[o.field], row.id);
  }
  // Web bị tắt giữa lúc gửi: có body nghĩa là lệnh tạo bài có thể đã tới Zernio.
  db.exec(`UPDATE posts SET status=CASE WHEN body IS NULL THEN 'draft' ELSE 'unknown' END, error='Web bị tắt giữa lúc gửi' WHERE status='sending'`);
  return db;
}
