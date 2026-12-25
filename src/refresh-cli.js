// Fetches every source once and prints what happened. Useful for checking the source list.
import { openDb } from './db.js';
import { makeIngest } from './ingest.js';
const db = openDb(process.env.DB_PATH || 'data/devdaily.db');
await makeIngest(db).refresh(true);
for (const s of db.all('SELECT title, type, error, (SELECT count(*) FROM item_sources WHERE source_id = sources.id) n FROM sources ORDER BY error IS NULL, title')) console.log(`${s.error ? 'FAIL' : ' ok '} ${String(s.n).padStart(4)}  ${s.type.padEnd(8)} ${s.title}${s.error ? `  (${s.error})` : ''}`);
db.close();
