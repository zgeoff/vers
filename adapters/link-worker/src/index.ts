export { createFeaturesLink } from './create-features-link';
export { createGameCalls } from './create-game-calls';
export { createGameLink } from './create-game-link';
export { createPageClient } from './create-page-client';
export { openGamePeer } from './open-game-peer';
export const systemClock = { now: Date.now };

export function randomBytes(byteCount: number) {
  return crypto.getRandomValues(new Uint8Array(byteCount));
}
