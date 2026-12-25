// Copies everything from the SQLite file into an empty PostgreSQL database.
// Usage: DATABASE_URL=postgres://user:password@host/name npm run copy-to-postgres
import { openDatabase } from '../server/database/open-database.js';
import { TABLES } from '../server/database/migrations.js';

if (!process.env.DATABASE_URL) { console.error('Set DATABASE_URL to the address of the PostgreSQL database.'); process.exit(1); }
const from = await openDatabase({ url: '' }), to = await openDatabase();
if (await to.one('SELECT id FROM users LIMIT 1')) { console.error('That database already has accounts in it. Use an empty one.'); process.exit(1); }

await to.transaction(async (target) => {
  for (const table of TABLES) {
    const rows = await from.many(`SELECT * FROM ${table}`);
    for (const row of rows) {
      const columns = Object.keys(row);
      await target.run(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`, ...Object.values(row));
    }
    // New rows must be numbered after the copied ones.
    if (rows.length && 'id' in rows[0]) await target.one(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT max(id) FROM ${table}))`);
    console.log(`${table}: ${rows.length}`);
  }
});
await from.close(); await to.close();
console.log('Done. Start the app with the same DATABASE_URL.');
