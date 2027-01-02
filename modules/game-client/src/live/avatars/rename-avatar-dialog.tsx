import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, Field, StatusButton } from '@vers/design-system';
import type { DeviceOutputs } from '@vers/device-contract';
import { match } from 'ts-pattern';
import { SAVE_KEY, SERVER_KEY } from '../../device/constants';
import { useAccountID } from '../../device/reads/use-account-id';
import { useGameParts } from '../../device/use-game-parts';
import { NAME_RULE } from './constants';

interface RenameAvatarDialogProps {
  readonly avatar: { readonly avatarID: string; readonly name: string };
  readonly onClose: () => void;
}

export function RenameAvatarDialog(props: Readonly<RenameAvatarDialogProps>) {
  const device = useGameParts().device;
  const accountID = useAccountID() ?? '';
  const queryClient = useQueryClient();

  const rename = useMutation({
    networkMode: 'always',

    // null once the avatar has the name
    mutationFn: async (name: string): Promise<string | null> => {
      if (!NAME_RULE.test(name)) {
        return 'A name has 3 to 16 letters, and nothing else';
      }

      const answer = await device.server.renameAvatar({
        accountID,
        input: { avatarID: props.avatar.avatarID, name },
      });

      const failure = formatFailure(answer);

      if (failure === null) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: [SAVE_KEY] }),
          queryClient.invalidateQueries({ queryKey: [SERVER_KEY, 'listAvatars'] }),
        ]);

        props.onClose();
      }

      return failure;
    },
  });

  const failure = rename.isError ? 'Something went wrong' : (rename.data ?? null);

  return (
    <Dialog
      closeLabel="Cancel"
      onOpenChange={(open) => {
        // a request that is on its way can't be taken back
        if (!open && !rename.isPending) {
          props.onClose();
        }
      }}
      open
      title={`Rename ${props.avatar.name}`}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();

          const typed = new FormData(event.currentTarget).get('name');

          const name = typeof typed === 'string' ? typed : '';

          rename.mutate(name);
        }}
      >
        <Field
          errors={failure === null ? [] : [failure]}
          inputProps={{
            autoComplete: 'off',
            autoFocus: true,
            defaultValue: props.avatar.name,
            id: 'new-name',
            name: 'name',
          }}
          labelProps={{ children: 'New name', htmlFor: 'new-name' }}
        />
        <StatusButton
          disabled={rename.isPending}
          status={rename.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
          type="submit"
        >
          Save name
        </StatusButton>
      </form>
    </Dialog>
  );
}

function formatFailure(answer: DeviceOutputs['server']['renameAvatar']): string | null {
  return match(answer)
    .with({ kind: 'answered', value: { kind: 'renamed' } }, () => null)
    .with(
      { kind: 'answered', value: { kind: 'name-taken' } },
      () => 'An avatar with that name already exists',
    )
    .with(
      { kind: 'no-answer' },
      () => 'Renaming an avatar needs a connection. Try again once you are online.',
    )
    .with({ kind: 'session-expired' }, () => 'Sign in again to rename an avatar.')
    .with({ kind: 'app-outdated' }, () => 'This game is too old. Update the game, then try again.')
    .with({ kind: 'not-found' }, () => 'This avatar was deleted.')
    .exhaustive();
}
