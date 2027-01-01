import { useMutation } from '@tanstack/react-query';
import { Dialog, StatusButton, Text } from '@vers/design-system';
import type { DeviceInputs, DeviceLink } from '@vers/device-contract';
import { useEffect } from 'react';
import { match } from 'ts-pattern';
import { useDeviceRead } from '../../device/reads/use-device-read';
import { useGameParts } from '../../device/use-game-parts';
import { formatLostPlay } from '../notices/format-lost-play';
import { runSignOut } from './run-sign-out';

interface Agreed {
  readonly kind: 'agreed';
  readonly input: DeviceInputs['signOut'];
}

// outside the game, for the account that was signed in there
interface AskedOutside {
  readonly kind: 'asked-outside';
  readonly accountID: string;
}

interface Pressed {
  readonly kind: 'pressed';
}

// Signs the player out, and asks first when that loses play. A fight can go on while the player reads
// the question, so it shows how much is unsent by now.
export function SignOutForm() {
  const parts = useGameParts();
  const saved = useDeviceRead({ key: ['readUnsent'], read: (device) => device.readUnsent() }).data;

  const signOut = useMutation({
    networkMode: 'always',
    mutationFn: async (request: Agreed | AskedOutside | Pressed) => {
      const unsent = await readAgreed(parts.device, request);

      if (unsent.kind !== 'agreed') {
        return unsent;
      }

      const input = unsent.input;

      const answer = await runSignOut(parts, input);

      return answer.kind === 'more-unsent' ? { ...answer, accountID: input.accountID } : answer;
    },
  });

  const mutate = signOut.mutate;

  useEffect(() => {
    // strict mode mounts twice, and a call from the first mount would leave the form without its
    // answer
    const timer = setTimeout(() => {
      const accountID = parts.takeSignOut();

      if (accountID !== null) {
        mutate({ kind: 'asked-outside', accountID });
      }
    }, 0);

    return () => {
      clearTimeout(timer);
    };
  }, [mutate, parts]);

  const answer = signOut.data;
  const question = answer?.kind === 'more-unsent' ? answer : null;

  const asked =
    question && saved && saved.fights > question.unsent.fights ? saved : question?.unsent;

  const failure = answer ? formatFailure(answer.kind) : null;
  const status = signOut.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle;

  return (
    <>
      <StatusButton
        disabled={signOut.isPending}
        onClick={() => {
          signOut.mutate({ kind: 'pressed' });
        }}
        status={failure === null ? status : StatusButton.Status.Error}
        type="button"
      >
        Log out
      </StatusButton>
      {failure !== null && <Text role="alert">{failure}</Text>}
      {question && asked && (
        <Dialog
          closeLabel="Cancel"
          onOpenChange={(open) => {
            if (!open) {
              signOut.reset();
            }
          }}
          open
          title="Log out and lose this progress?"
        >
          <Text>
            This device is holding {formatLostPlay(asked)} that the server has not confirmed.
          </Text>
          <Text>
            Log out now and you give that progress up for good. Cancel to keep it; it delivers once
            the server accepts it.
          </Text>
          <StatusButton
            onClick={() => {
              signOut.mutate({
                kind: 'agreed',
                input: { accountID: question.accountID, unsentFights: asked.fights },
              });
            }}
            status={StatusButton.Status.Idle}
            type="button"
          >
            Log out anyway
          </StatusButton>
        </Dialog>
      )}
    </>
  );
}

// a player with nothing unsent has nothing to agree to
async function readAgreed(
  device: Pick<DeviceLink, 'readUnsent'>,
  request: Agreed | AskedOutside | Pressed,
) {
  if (request.kind === 'agreed') {
    return request;
  }

  const unsent = await device.readUnsent();

  if ('kind' in unsent) {
    return unsent;
  }

  const accountID = unsent.accountID;

  if (accountID === null) {
    return { kind: 'signed-out' } as const;
  }

  const askedID = match(request)
    .with({ kind: 'asked-outside' }, (asked) => asked.accountID)
    .with({ kind: 'pressed' }, () => accountID)
    .exhaustive();

  // another tab can sign another account in while this page opens
  if (askedID !== accountID) {
    return { kind: 'signed-in-since' } as const;
  }

  return unsent.fights > 0
    ? ({ kind: 'more-unsent', unsent, accountID } as const)
    : ({ kind: 'agreed', input: { accountID, unsentFights: 0 } } as const);
}

type Answer = 'more-unsent' | 'no-answer' | 'signed-in-since' | 'signed-out';

function formatFailure(answer: Answer): string | null {
  return match(answer)
    .with('no-answer', () => 'Log out didn’t finish. Check your connection and try again.')
    .with('signed-in-since', () => 'You signed in again since, so nothing was logged out.')
    .with('more-unsent', 'signed-out', () => null)
    .exhaustive();
}
