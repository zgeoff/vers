export { createFeaturesLink } from './create-features-link';
export { createGameCalls } from './create-game-calls';
export { createGameLink } from './create-game-link';
export { createPageClient } from './create-page-client';
export { openGamePeer } from './open-game-peer';
export { connectDevice } from './device/connect-device';
export type { DeviceLink } from './device/connect-device';
export { createLinePort } from './device/create-line-port';
export { openPeerPort } from './device/open-peer-port';
export { serveDevice } from './device/serve-device';
export const systemClock = { now: Date.now };

export function randomBytes(byteCount: number) {
  return crypto.getRandomValues(new Uint8Array(byteCount));
}
