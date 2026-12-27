// Every change to the tables, in order. Add new changes to the end, and never edit an old one:
// databases that already ran it won't run it again.
// The SQL works in both SQLite and PostgreSQL. AUTO_ID becomes each one's self-numbering key.
export const MIGRATIONS = [
  // 1: the first version
  [
    `CREATE TABLE IF NOT EXISTS users(id AUTO_ID, username TEXT NOT NULL, pass TEXT NOT NULL, prefs TEXT NOT NULL DEFAULT '{}', created BIGINT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires BIGINT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS sources(id AUTO_ID, type TEXT NOT NULL, ref TEXT NOT NULL, title TEXT NOT NULL, depth DOUBLE PRECISION NOT NULL DEFAULT 0.5, hints TEXT NOT NULL DEFAULT '[]',
      owner INTEGER REFERENCES users(id) ON DELETE CASCADE, fetched BIGINT NOT NULL DEFAULT 0, error TEXT, UNIQUE(type, ref, owner))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS shared_source ON sources(type, ref) WHERE owner IS NULL`,
    `CREATE TABLE IF NOT EXISTS muted(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE, PRIMARY KEY(user_id, source_id))`,
    `CREATE TABLE IF NOT EXISTS items(id AUTO_ID, url TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '',
      video_id TEXT, published BIGINT NOT NULL, minutes INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0, discuss TEXT NOT NULL DEFAULT '', depth DOUBLE PRECISION NOT NULL, topics TEXT NOT NULL, terms TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS items_pub ON items(published)`,
    `CREATE TABLE IF NOT EXISTS item_sources(item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE, PRIMARY KEY(item_id, source_id))`,
    `CREATE INDEX IF NOT EXISTS item_sources_s ON item_sources(source_id)`,
    `CREATE TABLE IF NOT EXISTS events(id AUTO_ID, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, type TEXT NOT NULL, at BIGINT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS events_u ON events(user_id, type, at)`,
    `CREATE TABLE IF NOT EXISTS seen(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, n INTEGER NOT NULL, at BIGINT NOT NULL, PRIMARY KEY(user_id, item_id))`,
    `CREATE TABLE IF NOT EXISTS saved(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, at BIGINT NOT NULL, PRIMARY KEY(user_id, item_id))`,
    `CREATE TABLE IF NOT EXISTS notes(id AUTO_ID, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, item_id INTEGER REFERENCES items(id) ON DELETE SET NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
      pinned INTEGER NOT NULL DEFAULT 0, deleted BIGINT NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1, created BIGINT NOT NULL, updated BIGINT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS notes_u ON notes(user_id, updated)`,
    `CREATE TABLE IF NOT EXISTS scratch(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, rev INTEGER NOT NULL, updated BIGINT NOT NULL)`,
  ],
  // 2: usernames ignore case in every database, and pages are checked once for a cover image
  [
    `CREATE UNIQUE INDEX username_ignoring_case ON users(lower(username))`,
    `ALTER TABLE items ADD COLUMN image_checked INTEGER NOT NULL DEFAULT 0`,
    // The first version stored the feed's own address for items that had no picture.
    `UPDATE items SET image = '' WHERE image IN (SELECT ref FROM sources)`,
  ],
  // 3: how good an item is, and what other people said about it
  [
    `ALTER TABLE items ADD COLUMN quality DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE items ADD COLUMN proof TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE items ADD COLUMN quote TEXT NOT NULL DEFAULT ''`,
    // Blogs and channels were picked by hand. Everything else gets its value from reading the sources again.
    `UPDATE items SET quality = 0.5 WHERE id IN (SELECT x.item_id FROM item_sources x JOIN sources s ON s.id = x.source_id WHERE s.type IN ('rss', 'youtube', 'shorts'))`,
    `UPDATE sources SET fetched = 0`,
  ],
  // 4: when a search last returned an item, so that old search results can be cleared out
  [
    `ALTER TABLE items ADD COLUMN found BIGINT NOT NULL DEFAULT 0`,
  ],
  // 5: reads the collection again right away, because it now holds the must-learn items
  [
    `UPDATE sources SET fetched = 0 WHERE type = 'collection'`,
  ],
];

/** All tables, ordered so that each one comes after the tables it refers to. */
export const TABLES = ['users', 'sessions', 'sources', 'muted', 'items', 'item_sources', 'events', 'seen', 'saved', 'notes', 'scratch'];
