import { hashPassword, checkPassword, startSession, endSession, sessionCookie } from '../accounts/passwords-and-sessions.js';
import * as users from '../database/user-queries.js';
import { TOPICS, PRESETS } from '../recommendations/topics.js';
import { ensure, requireText, requireTopics } from '../request-checks.js';

const FIFTEEN_MINUTES = 15 * 6e4;
export const LAYOUTS = ['list', 'tiles'];

export function accountRoutes({ db, refresher, allowSignup, secureCookie }) {
  const attempts = new Map();
  const recentAttempts = (key) => {
    const recent = (attempts.get(key) || []).filter((t) => Date.now() - t < FIFTEEN_MINUTES);
    if (attempts.size > 5000) attempts.clear();
    attempts.set(key, recent);
    return recent;
  };
  const toAccount = (user) => ({ username: user.username, prefs: JSON.parse(user.prefs) });
  const signIn = async (response, user) => {
    response.setHeader('set-cookie', sessionCookie(await startSession(db, user.id), secureCookie));
    return toAccount(user);
  };
  const canSignUp = async () => allowSignup || !(await users.anyUserExists(db));

  return {
    'GET /api/meta': async () => ({ topics: TOPICS.map(({ id, name, group }) => ({ id, name, group })), presets: PRESETS, signup: await canSignUp() }),
    'GET /api/me': ({ user }) => toAccount(user),
    'POST /api/signup': async ({ body, response, address }) => {
      ensure(await canSignUp(), 'New accounts are turned off on this server.', 403);
      const name = requireText(body.username, 40, 'Username').trim();
      ensure(/^[\p{L}\p{N}_.-]{2,40}$/u.test(name), 'Use 2 to 40 letters, numbers, dots, dashes or underscores for the username.');
      ensure(requireText(body.password, 200, 'Password').length >= 8, 'Use at least 8 characters for the password.');
      const tries = recentAttempts(`signup ${address}`);
      ensure(tries.length < 20, 'Too many attempts. Try again in 15 minutes.', 429);
      tries.push(Date.now());
      const id = await users.createUser(db, name, await hashPassword(body.password));
      ensure(id, 'That username is taken.', 409);
      return signIn(response, await users.findUser(db, id));
    },
    'POST /api/login': async ({ body, response, address }) => {
      const name = requireText(body.username, 40, 'Username').trim(), password = requireText(body.password, 200, 'Password');
      const tries = recentAttempts(`login ${address} ${name.toLowerCase()}`);
      ensure(tries.length < 10, 'Too many attempts. Try again in 15 minutes.', 429);
      tries.push(Date.now());
      const user = await users.findUserByName(db, name);
      ensure(await checkPassword(password, user?.pass), 'The username or password is wrong.', 401);
      tries.length = 0;
      return signIn(response, user);
    },
    'POST /api/logout': async ({ response, token }) => {
      await endSession(db, token);
      response.setHeader('set-cookie', sessionCookie('', secureCookie));
      return {};
    },
    'PUT /api/prefs': async ({ user, body }) => {
      const know = requireTopics(body.know), learn = requireTopics(body.learn).filter((t) => !know.includes(t));
      ensure(know.length + learn.length > 0, 'Pick at least one topic.');
      ensure(typeof body.depth === 'number' && body.depth >= 0 && body.depth <= 1, 'Depth must be between 0 and 1.');
      const prefs = { ...JSON.parse(user.prefs), know, learn, depth: body.depth };
      await users.savePreferences(db, user.id, prefs);
      await refresher.addTopics([...know, ...learn]);
      refresher.refresh().catch((e) => console.error('Refresh failed:', e.message));
      return { username: user.username, prefs };
    },
    'PUT /api/prefs/layout': async ({ user, body }) => {
      ensure(LAYOUTS.includes(body.layout), 'Unknown layout.');
      const prefs = { ...JSON.parse(user.prefs), layout: body.layout };
      await users.savePreferences(db, user.id, prefs);
      return { username: user.username, prefs };
    },
  };
}
