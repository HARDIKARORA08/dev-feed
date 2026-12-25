import { TOPIC } from './recommendations/topics.js';

/** An error whose message is safe to show to the person. */
export class RequestError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
export function ensure(ok, message, status = 400) { if (!ok) throw new RequestError(status, message); }
export function requireText(value, maxLength, name) {
  ensure(typeof value === 'string' && value.length <= maxLength, `${name} is missing or too long.`);
  return value;
}
export function requireTopics(value) {
  ensure(Array.isArray(value) && value.every((t) => TOPIC.has(t)), 'Unknown topic.');
  return [...new Set(value)];
}
