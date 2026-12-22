import type { PlayMoment } from './types';

// a sign-in on a device that is already signed in does nothing, and nor does a sign-out elsewhere
export function hasSessionChanged(
  before: Readonly<PlayMoment>,
  after: Readonly<PlayMoment>,
): boolean {
  return (
    before.devices.laptop.isSignedIn !== after.devices.laptop.isSignedIn ||
    before.devices.phone.isSignedIn !== after.devices.phone.isSignedIn
  );
}
