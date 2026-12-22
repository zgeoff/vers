import type { Step } from '../types';
import type { PlayMoment } from './types';

// a device takes its choice from the account at a sign-in, so what it holds then is unknown here
export function isRetryOnAfter(
  wasRetryOn: boolean,
  step: Readonly<Step>,
  before: Readonly<PlayMoment>,
): boolean {
  if (step.kind === 'sign-in' || step.kind === 'sign-out') {
    return false;
  }

  if (step.kind !== 'choose-auto-retry') {
    return wasRetryOn;
  }

  const view = before.devices[step.device];

  return view.isOpen && view.isSignedIn ? step.isOn : wasRetryOn && step.isOn;
}
