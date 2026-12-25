import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openSqlite(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const file = new DatabaseSync(path);
  file.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const statements = new Map();
  const prepare = (sql) => statements.get(sql) || (statements.set(sql, file.prepare(sql)), statements.get(sql));
  const direct = {
    one: async (sql, ...values) => prepare(sql).get(...values),
    many: async (sql, ...values) => prepare(sql).all(...values),
    run: async (sql, ...values) => { prepare(sql).run(...values); },
  };

  // SQLite has one connection here, so work waits its turn. Otherwise another request could
  // slip its changes into a transaction that is still open.
  let last = Promise.resolve();
  const inTurn = (work) => { const result = last.then(work); last = result.catch(() => {}); return result; };

  return {
    autoId: 'INTEGER PRIMARY KEY',
    one: (...a) => inTurn(() => direct.one(...a)),
    many: (...a) => inTurn(() => direct.many(...a)),
    run: (...a) => inTurn(() => direct.run(...a)),
    transaction: (work) => inTurn(async () => {
      file.exec('BEGIN IMMEDIATE');
      try { const result = await work(direct); file.exec('COMMIT'); return result; } catch (e) { file.exec('ROLLBACK'); throw e; }
    }),
    close: () => inTurn(() => file.close()),
  };
}
