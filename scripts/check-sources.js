// Reads every source once and prints which ones work.
import { openDatabase } from '../server/database/open-database.js';
import { createSourceRefresher } from '../server/sources/refresh-sources.js';
const db = await openDatabase();
await (await createSourceRefresher(db)).refresh(true);
const rows = await db.many('SELECT s.title, s.type, s.error, (SELECT count(*) FROM item_sources WHERE source_id = s.id) AS n FROM sources s ORDER BY CASE WHEN s.error IS NULL THEN 1 ELSE 0 END, s.title');
for (const s of rows) console.log(`${s.error ? 'FAIL' : ' ok '} ${String(s.n).padStart(4)}  ${s.type.padEnd(8)} ${s.title}${s.error ? `  (${s.error})` : ''}`);
process.exit(0);
