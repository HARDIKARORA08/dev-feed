import { openDb } from './src/db.js';
import { makeIngest } from './src/ingest.js';
import { makeApp } from './src/app.js';

const { PORT = 4321, HOST = '127.0.0.1', DB_PATH = 'data/devdaily.db', ALLOW_SIGNUP = 'true', SECURE_COOKIE = 'false', NO_FETCH } = process.env;
const db = openDb(DB_PATH);
const ingest = makeIngest(db);
const server = makeApp(db, ingest, { allowSignup: ALLOW_SIGNUP !== 'false', secure: SECURE_COOKIE === 'true' });
server.listen(Number(PORT), HOST, () => console.log(`Dev Daily is at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));

if (!NO_FETCH) {
  ingest.refresh();
  setInterval(() => ingest.refresh(), 5 * 6e4).unref();
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(); server.closeAllConnections(); db.close(); process.exit(0); });
