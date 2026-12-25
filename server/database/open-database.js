// Opens the database and brings its tables up to date.
// SQLite is the default. Set DATABASE_URL to a postgres:// address to use PostgreSQL instead.
//
// Both kinds offer the same four functions, so the rest of the app doesn't know which one it uses:
//   one(sql, ...values)   the first row, or undefined
//   many(sql, ...values)  all rows
//   run(sql, ...values)   nothing
//   transaction(work)     runs work(database) so that all of it is stored, or none of it
import { MIGRATIONS } from './migrations.js';

export async function openDatabase({ url = process.env.DATABASE_URL, path = process.env.DB_PATH || 'data/devdaily.db' } = {}) {
  const database = url
    ? await (await import('./postgres-database.js')).connectPostgres(url)
    : (await import('./sqlite-database.js')).openSqlite(path);
  await migrate(database);
  return database;
}

async function migrate(database) {
  await database.run('CREATE TABLE IF NOT EXISTS migrations(version INTEGER PRIMARY KEY, applied BIGINT NOT NULL)');
  const done = new Set((await database.many('SELECT version FROM migrations')).map((m) => m.version));
  for (const [index, statements] of MIGRATIONS.entries()) {
    const version = index + 1;
    if (done.has(version)) continue;
    await database.transaction(async (db) => {
      for (const sql of statements) await db.run(sql.replaceAll('AUTO_ID', database.autoId));
      await db.run('INSERT INTO migrations(version, applied) VALUES(?,?)', version, Date.now());
    });
  }
}
