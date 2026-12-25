import { openDatabase } from './database/open-database.js';
import { createSourceRefresher } from './sources/refresh-sources.js';
import { createHttpServer } from './http-server.js';

const { PORT = 4321, HOST = '127.0.0.1', ALLOW_SIGNUP = 'true', SECURE_COOKIE = 'false', NO_FETCH } = process.env;
const db = await openDatabase();
const refresher = await createSourceRefresher(db);
const server = createHttpServer({ db, refresher, allowSignup: ALLOW_SIGNUP !== 'false', secureCookie: SECURE_COOKIE === 'true' });
server.listen(Number(PORT), HOST, () => console.log(`Dev Daily is at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));

if (!NO_FETCH) {
  const refresh = () => refresher.refresh().catch((e) => console.error('Refresh failed:', e.message));
  refresh();
  setInterval(refresh, 5 * 6e4).unref();
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { server.close(); server.closeAllConnections(); await db.close(); process.exit(0); });
