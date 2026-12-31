import type { DeviceInputs, DeviceOutputs } from '@vers/device-contract';
import { setSignOut } from '../../device/state/set-sign-out';
import type { GameParts } from '../../device/types';
import { endSession } from './end-session';

type SignOutInput = DeviceInputs['signOut'];

type SignOutAnswer = DeviceOutputs['signOut'] | { readonly kind: 'no-answer' };

// Signs this device out, and then the app. The device says that nobody is signed in before its own
// answer comes, so the page is told first that this is the player's sign-out.
export async function runSignOut(
  parts: Pick<GameParts, 'device' | 'endSession'>,
  input: SignOutInput,
): Promise<SignOutAnswer> {
  setSignOut({ accountID: input.accountID, hasFailed: false });

  const answer = await parts.device.signOut(input);

  if (answer.kind === 'signed-out') {
    await endSession(parts, input.accountID);
  } else {
    setSignOut(null);
  }

  return answer;
}
