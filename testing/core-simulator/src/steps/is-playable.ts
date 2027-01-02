import type { WorldKind } from '../types';
import type { Step } from './step-schema';

// A completely offline game has one device, no connection to lose, and no account to sign in to.
const ONLINE_ONLY: ReadonlySet<Step['kind']> = new Set([
  'set-connection',
  'lose-reply',
  'delay-reply',
  'lose-delivery-reply',
  'settle',
  'sign-in',
  'sign-out',
]);

export function isPlayable(world: WorldKind, step: Step) {
  if (world === 'online') {
    return true;
  }

  if (step.kind === 'kill-service') {
    return step.service === 'game' || step.service === 'features';
  }

  return !ONLINE_ONLY.has(step.kind) && !('device' in step && step.device === 'phone');
}
