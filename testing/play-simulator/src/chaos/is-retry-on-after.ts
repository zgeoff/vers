import type { Step } from '../types';
import { hasSessionChanged } from './has-session-changed';
import type { PlayMoment } from './types';

// a device takes its choice from the account at a sign-in, so what it holds then is unknown here
export function isRetryOnAfter(
  wasRetryOn: boolean,
  step: Readonly<Step>,
  before: Readonly<PlayMoment>,
  after: Readonly<PlayMoment>,
): boolean {
  if (hasSessionChanged(before, after)) {
    return false;
  }

  if (step.kind !== 'choose-auto-retry') {
    return wasRetryOn;
  }

  const view = before.devices[step.device];

  return view.isOpen && view.isSignedIn ? step.isOn : wasRetryOn && step.isOn;
}
