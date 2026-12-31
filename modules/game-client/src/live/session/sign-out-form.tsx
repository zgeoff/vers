import { useMutation } from '@tanstack/react-query';
import { Dialog, StatusButton, Text } from '@vers/design-system';
import type { DeviceInputs } from '@vers/device-contract';
import { match } from 'ts-pattern';
import { useGameParts } from '../../device/use-game-parts';
import { formatLostPlay } from '../notices/format-notice';
import { runSignOut } from './run-sign-out';

type Agreed = DeviceInputs['signOut'];

// Signs the player out, and asks first when that loses play. The device counts again, so play that
// was saved while the player read the question is asked about too.
export function SignOutForm() {
  const parts = useGameParts();

  const signOut = useMutation({
    networkMode: 'always',
    mutationFn: async (agreed: Agreed | null) => {
      const unsent = await parts.device.readUnsent();

      if ('kind' in unsent) {
        return unsent;
      }

      const accountID = agreed?.accountID ?? unsent.accountID;

      if (accountID === null) {
        return { kind: 'signed-out' } as const;
      }

      if (agreed === null && unsent.fights > 0) {
        return { kind: 'more-unsent', unsent, accountID } as const;
      }

      const answer = await runSignOut(parts, agreed ?? { accountID, unsentFights: 0 });

      return answer.kind === 'more-unsent' ? { ...answer, accountID } : answer;
    },
  });

  const answer = signOut.data;
  const question = answer?.kind === 'more-unsent' ? answer : null;
  const failure = answer ? formatFailure(answer.kind) : null;
  const status = signOut.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle;

  return (
    <>
      <StatusButton
        disabled={signOut.isPending}
        onClick={() => {
          signOut.mutate(null);
        }}
        status={failure === null ? status : StatusButton.Status.Error}
        type="button"
      >
        Log out
      </StatusButton>
      {failure !== null && <Text role="alert">{failure}</Text>}
      {question !== null && (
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
            This device is holding {formatLostPlay(question.unsent)} that the server has not
            confirmed.
          </Text>
          <Text>
            Log out now and you give that progress up for good. Cancel to keep it; it delivers once
            the server accepts it.
          </Text>
          <StatusButton
            onClick={() => {
              signOut.mutate({
                accountID: question.accountID,
                unsentFights: question.unsent.fights,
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

type Answer = 'more-unsent' | 'no-answer' | 'signed-in-since' | 'signed-out';

function formatFailure(answer: Answer): string | null {
  return match(answer)
    .with('no-answer', () => 'Log out didn’t finish. Check your connection and try again.')
    .with('signed-in-since', () => 'You signed in again since, so nothing was logged out.')
    .with('more-unsent', 'signed-out', () => null)
    .exhaustive();
}
