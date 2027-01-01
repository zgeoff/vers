import type { Hold } from './read-holds';

// The error backend groups errors by their message. The time makes a second hold for the same reason an
// issue of its own, and keeps one issue for a hold that is reported again.
export function describeHold(hold: Hold) {
  const [first] = hold.differences;
  const more = hold.differences.length - 1;

  const what = first
    ? `${first.path} proved ${JSON.stringify(first.proved)}, sent ${JSON.stringify(first.sent)}`
    : 'nothing named';

  const rest = more > 0 ? ` (${more} more)` : '';

  const since = new Date(hold.heldSinceMs).toISOString();

  return `Avatar ${hold.avatarID} is held on rules version ${hold.version} since ${since}: ${what}${rest}. Run bun holds list.`;
}
