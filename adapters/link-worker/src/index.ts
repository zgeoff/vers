export { createFeaturesLink } from './create-features-link';
export { createGameCalls } from './create-game-calls';
export { createGameLink } from './create-game-link';
export { createPageClient } from './create-page-client';
export { openGamePeer } from './open-game-peer';
export { acceptPages } from './device/accept-pages';
export { acceptProgramPages } from './device/accept-program-pages';
export { connectDevice } from './device/connect-device';
export { openProgramPort } from './device/open-program-port';
export { openWindowPort } from './device/open-window-port';
export { openWorkerPort } from './device/open-worker-port';
export type { LinkPort } from './device/types';
export { servePortCalls } from './ports/serve-port-calls';
export { serveDevice } from './device/serve-device';
export { hearTrouble } from './device/hear-trouble';
export { servePages } from './device/serve-pages';
export { createPlayTrouble } from './workers/create-play-trouble';
export { openLocalWorkers } from './workers/open-local-workers';
export { TroubleMessageSchema } from './workers/trouble-message-schema';
export type { StateReports, TroubleMessage, WorkerStates } from './workers/types';
export const systemClock = { now: Date.now };

export function randomBytes(byteCount: number) {
  return crypto.getRandomValues(new Uint8Array(byteCount));
}
