import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, StatusButton, Text } from '@vers/design-system';
import type { DeviceInputs, DeviceLink } from '@vers/device-contract';
import { ignoreRejection } from '@zgeoff/std';
import { useEffect } from 'react';
import { match } from 'ts-pattern';
import { SAVE_KEY } from '../../device/constants';
import { useDeviceRead } from '../../device/reads/use-device-read';
import { useGameParts } from '../../device/use-game-parts';
import { formatLostPlay } from '../notices/format-lost-play';
import { runSignOut } from './run-sign-out';

type LostPlay = Parameters<typeof formatLostPlay>[0];

const READ_UNSENT = 'readUnsent';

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

// Signs the player out, and asks first when that loses play. While the player reads the question, a
// fight can end or the server can take one, so it shows how much is unsent by now.
export function SignOutForm() {
  const parts = useGameParts();
  const queryClient = useQueryClient();
  const saved = useDeviceRead({ key: [READ_UNSENT], read: (device) => device.readUnsent() }).data;

  // the device's answer shows at once, and a new read follows, because the count can change while the
  // answer travels
  const setQuestion = (accountID: string, unsent: LostPlay) => {
    const queryKey = [SAVE_KEY, READ_UNSENT];

    queryClient.setQueryData(queryKey, { ...unsent, accountID });

    ignoreRejection(queryClient.invalidateQueries({ queryKey }), 'the read shows its own failure');

    return { kind: 'more-unsent', accountID } as const;
  };

  const signOut = useMutation({
    networkMode: 'always',
    mutationFn: async (request: Agreed | AskedOutside | Pressed) => {
      const unsent = await readAgreed(parts.device, request);

      if (unsent.kind === 'more-unsent') {
        return setQuestion(unsent.accountID, unsent.unsent);
      }

      if (unsent.kind !== 'agreed') {
        return unsent;
      }

      const input = unsent.input;

      const answer = await runSignOut(parts, input);

      return answer.kind === 'more-unsent' ? setQuestion(input.accountID, answer.unsent) : answer;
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
      {question && saved && (
        <Dialog
          closeLabel="Cancel"
          onOpenChange={(open) => {
            if (!open) {
              signOut.reset();
            }
          }}
          open
          title={saved.fights > 0 ? 'Log out and lose this progress?' : 'Log out?'}
        >
          {saved.fights > 0 ? (
            <>
              <Text>
                This device is holding {formatLostPlay(saved)} that the server has not confirmed.
              </Text>
              <Text>
                Log out now and you give that progress up for good. Cancel to keep it; it delivers
                once the server accepts it.
              </Text>
            </>
          ) : (
            <Text>The server has all your progress now, so you lose nothing.</Text>
          )}
          {/* with a button each, a press that began on the one never agrees to the other */}
          <StatusButton
            key={saved.fights > 0 ? 'loses' : 'keeps'}
            onClick={() => {
              signOut.mutate({
                kind: 'agreed',
                input: { accountID: question.accountID, unsentFights: saved.fights },
              });
            }}
            status={StatusButton.Status.Idle}
            type="button"
          >
            {saved.fights > 0 ? 'Log out anyway' : 'Log out now'}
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
