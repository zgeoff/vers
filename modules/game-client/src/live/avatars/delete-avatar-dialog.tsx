import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, Field, StatusButton, Text } from '@vers/design-system';
import type { DeviceOutputs } from '@vers/device-contract';
import { match } from 'ts-pattern';
import { SAVE_KEY, SERVER_KEY } from '../../device/constants';
import { useAccountID } from '../../device/reads/use-account-id';
import { useGameParts } from '../../device/use-game-parts';

interface DeleteAvatarDialogProps {
  readonly avatar: { readonly avatarID: string; readonly name: string };
  readonly onClose: () => void;
}

const NAME_DIFFERS = 'That isn’t its name. Type it with the same capitals.';

// the player types the avatar's name, so that no slip of a finger deletes one
export function DeleteAvatarDialog(props: Readonly<DeleteAvatarDialogProps>) {
  const device = useGameParts().device;
  const accountID = useAccountID() ?? '';
  const queryClient = useQueryClient();
  const avatar = props.avatar;

  const removal = useMutation({
    networkMode: 'always',

    // null once the avatar is gone
    mutationFn: async (name: string): Promise<string | null> => {
      if (name !== avatar.name) {
        return NAME_DIFFERS;
      }

      const answer = await device.server.deleteAvatar({
        accountID,
        input: { avatarID: avatar.avatarID, name },
      });

      const failure = formatFailure(answer);

      if (failure === null) {
        props.onClose();
      }

      // another device may have renamed or deleted it
      if (answer.kind === 'answered') {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: [SAVE_KEY] }),
          queryClient.invalidateQueries({ queryKey: [SERVER_KEY, 'listAvatars'] }),
        ]);
      }

      return failure;
    },
  });

  const failure = removal.isError ? 'Something went wrong' : (removal.data ?? null);

  return (
    <Dialog
      closeLabel="Keep it"
      onOpenChange={(open) => {
        // a request that is on its way can't be taken back
        if (!open && !removal.isPending) {
          props.onClose();
        }
      }}
      open
      title={`Delete ${avatar.name}?`}
    >
      <Text>
        {avatar.name} is gone for good, with everything it holds. Any play that waits to be sent is
        lost.
      </Text>
      <form
        onSubmit={(event) => {
          event.preventDefault();

          const typed = new FormData(event.currentTarget).get('name');

          const name = typeof typed === 'string' ? typed : '';

          removal.mutate(name);
        }}
      >
        <Field
          errors={failure === null ? [] : [failure]}
          inputProps={{ autoComplete: 'off', autoFocus: true, id: 'deleted-name', name: 'name' }}
          labelProps={{
            children: `Type ${avatar.name} to delete it`,
            htmlFor: 'deleted-name',
          }}
        />
        <StatusButton
          disabled={removal.isPending}
          status={removal.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
          type="submit"
        >
          Delete avatar
        </StatusButton>
      </form>
    </Dialog>
  );
}

function formatFailure(answer: DeviceOutputs['server']['deleteAvatar']): string | null {
  return match(answer)
    .with({ kind: 'answered', value: { kind: 'deleted' } }, () => null)
    .with({ kind: 'answered', value: { kind: 'name-differs' } }, () => NAME_DIFFERS)
    .with(
      { kind: 'no-answer' },
      () => 'Deleting an avatar needs a connection. Try again once you are online.',
    )
    .with({ kind: 'session-expired' }, () => 'Sign in again to delete an avatar.')
    .with({ kind: 'app-outdated' }, () => 'This game is too old. Update the game, then try again.')
    .with({ kind: 'not-found' }, () => 'This avatar was deleted already.')
    .exhaustive();
}
