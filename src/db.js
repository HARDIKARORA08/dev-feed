import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
  PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL, pass TEXT NOT NULL, prefs TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sources(id INTEGER PRIMARY KEY, type TEXT NOT NULL, ref TEXT NOT NULL, title TEXT NOT NULL, depth REAL NOT NULL DEFAULT .5, hints TEXT NOT NULL DEFAULT '[]',
    owner INTEGER REFERENCES users ON DELETE CASCADE, fetched INTEGER NOT NULL DEFAULT 0, error TEXT, UNIQUE(type, ref, owner));
  CREATE UNIQUE INDEX IF NOT EXISTS shared_source ON sources(type, ref) WHERE owner IS NULL;
  CREATE TABLE IF NOT EXISTS muted(user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, source_id INTEGER NOT NULL REFERENCES sources ON DELETE CASCADE, PRIMARY KEY(user_id, source_id));
  CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, url TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '',
    video_id TEXT, published INTEGER NOT NULL, minutes INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0, discuss TEXT NOT NULL DEFAULT '', depth REAL NOT NULL, topics TEXT NOT NULL, terms TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS items_pub ON items(published);
  CREATE TABLE IF NOT EXISTS item_sources(item_id INTEGER NOT NULL REFERENCES items ON DELETE CASCADE, source_id INTEGER NOT NULL REFERENCES sources ON DELETE CASCADE, PRIMARY KEY(item_id, source_id));
  CREATE INDEX IF NOT EXISTS item_sources_s ON item_sources(source_id);
  CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, item_id INTEGER NOT NULL REFERENCES items ON DELETE CASCADE, type TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS events_u ON events(user_id, type, at);
  CREATE TABLE IF NOT EXISTS seen(user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, item_id INTEGER NOT NULL REFERENCES items ON DELETE CASCADE, n INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(user_id, item_id));
  CREATE TABLE IF NOT EXISTS saved(user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, item_id INTEGER NOT NULL REFERENCES items ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY(user_id, item_id));
  CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, item_id INTEGER REFERENCES items ON DELETE SET NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, updated INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS notes_u ON notes(user_id, updated);
  CREATE TABLE IF NOT EXISTS scratch(user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE, body TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL);
  `);
  const cache = new Map();
  const q = (sql) => cache.get(sql) || (cache.set(sql, db.prepare(sql)), cache.get(sql));
  return {
    raw: db,
    get: (sql, ...a) => q(sql).get(...a),
    all: (sql, ...a) => q(sql).all(...a),
    run: (sql, ...a) => q(sql).run(...a),
    tx(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    close: () => db.close(),
  };
}
