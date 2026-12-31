import type { SessionCheck } from '../types';

const MOST_AGE_MS = 5000;

// counted from the question, because nothing says when accounts read the session before it answered
export function requireRecentCheck(check: SessionCheck, nowMs: number) {
  if (nowMs - check.askedAtMs > MOST_AGE_MS) {
    throw new Error('SERVICE_UNAVAILABLE');
  }
}
