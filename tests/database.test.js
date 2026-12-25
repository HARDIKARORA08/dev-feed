import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../server/database/open-database.js';
import { findUserByName, createUser } from '../server/database/user-queries.js';

test('a database from the first version keeps its data when it is upgraded', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'devdaily-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const path = join(folder, 'old.db'), old = new DatabaseSync(path);
  old.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL, pass TEXT NOT NULL, prefs TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL);
    INSERT INTO users(username, pass, created) VALUES('Ana', 'x', 1);
    CREATE TABLE items(id INTEGER PRIMARY KEY, url TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '',
    video_id TEXT, published INTEGER NOT NULL, minutes INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0, discuss TEXT NOT NULL DEFAULT '', depth REAL NOT NULL, topics TEXT NOT NULL, terms TEXT NOT NULL);`);
  old.close();
  for (let start = 0; start < 2; start++) {
    const db = await openDatabase({ url: '', path });
    assert.equal((await findUserByName(db, 'ANA')).username, 'Ana');
    await db.many('SELECT image_checked FROM items');
    await db.close();
  }
});

test('a failed transaction stores nothing, and other work is not caught up in it', async () => {
  const db = await openDatabase({ url: '', path: ':memory:' });
  const failed = db.transaction(async (t) => { await createUser(t, 'inside', 'x'); await new Promise((r) => setTimeout(r, 20)); throw new Error('stop'); });
  const outside = createUser(db, 'outside', 'x');
  await assert.rejects(failed, /stop/);
  await outside;
  assert.equal(await findUserByName(db, 'inside'), undefined);
  assert.ok(await findUserByName(db, 'outside'));
  assert.equal(await createUser(db, 'OUTSIDE', 'x'), undefined);
  await db.close();
});
