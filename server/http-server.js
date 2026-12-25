// Serves the pages in client/ and passes /api requests to the routes.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findSignedInUser, readSessionCookie } from './accounts/passwords-and-sessions.js';
import { accountRoutes } from './routes/account-routes.js';
import { feedRoutes } from './routes/feed-routes.js';
import { newsRoutes } from './routes/news-routes.js';
import { noteRoutes } from './routes/note-routes.js';
import { searchRoutes } from './routes/search-routes.js';
import { sourceRoutes } from './routes/source-routes.js';
import { ensure, RequestError } from './request-checks.js';

const CLIENT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'client');
const FILE_TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const SECURITY_HEADERS = {
  // YouTube's player refuses to start without a referrer, so this sends the origin and nothing more.
  'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; img-src 'self' https: data:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const WITHOUT_SIGN_IN = new Set(['POST /api/signup', 'POST /api/login', 'GET /api/meta']);

async function readJson(request) {
  let size = 0;
  const parts = [];
  for await (const c of request) { size += c.length; ensure(size <= 1e6, 'That is too large.', 413); parts.push(c); }
  if (!size) return {};
  try { const value = JSON.parse(Buffer.concat(parts)); if (value && typeof value === 'object') return value; } catch { /* handled below */ }
  throw new RequestError(400, 'Bad request.');
}

async function sendFile(path, response) {
  const file = join(CLIENT, normalize(decodeURIComponent(path)).replace(/^([/\\]|\.\.)+/, '') || 'index.html');
  ensure(file.startsWith(CLIENT + sep), 'Not found.', 404);
  const data = await readFile(file).catch(() => { throw new RequestError(404, 'Not found.'); });
  response.writeHead(200, { 'content-type': FILE_TYPES[extname(file)] || 'application/octet-stream', 'cache-control': extname(file) === '.woff2' ? 'max-age=31536000' : 'no-cache' }).end(data);
}

export function createHttpServer({ db, refresher, allowSignup = true, secureCookie = false }) {
  const services = { db, refresher, allowSignup, secureCookie };
  const routes = { ...accountRoutes(services), ...feedRoutes(services), ...newsRoutes(services), ...noteRoutes(services), ...searchRoutes(services), ...sourceRoutes(services) };

  async function answerApi(request, response, url) {
    const id = url.pathname.match(/\/(\d+)(?=\/|$)/)?.[1], name = `${request.method} ${url.pathname.replace(/\/\d+(?=\/|$)/, '/:id')}`;
    ensure(Object.hasOwn(routes, name), 'Not found.', 404);
    // Browsers can't send this content type across sites without asking first, which stops forged requests.
    if (request.method !== 'GET') ensure((request.headers['content-type'] || '').startsWith('application/json'), 'Send JSON.', 415);
    const token = readSessionCookie(request.headers.cookie), user = await findSignedInUser(db, token);
    ensure(user || WITHOUT_SIGN_IN.has(name), 'Sign in first.', 401);
    const body = request.method === 'GET' ? {} : await readJson(request);
    const result = await routes[name]({ response, user, token, body, id: id && Number(id), query: url.searchParams, address: request.socket.remoteAddress });
    response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(result));
  }

  return createServer(async (request, response) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await answerApi(request, response, url);
      ensure(request.method === 'GET' || request.method === 'HEAD', 'Not found.', 404);
      await sendFile(url.pathname, response);
    } catch (e) {
      const status = e instanceof RequestError ? e.status : e instanceof URIError ? 400 : 500;
      if (status === 500) console.error(e);
      if (!response.headersSent) response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: status === 500 ? 'Something went wrong on the server.' : e.message, ...e.details }));
    }
  });
}
