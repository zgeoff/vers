import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DeviceInputs, DeviceOutputs } from '@vers/device-contract';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { match } from 'ts-pattern';
import { AvatarCreateForm } from '../../avatars';
import { SERVER_KEY } from '../../device/constants';
import { useAccountID } from '../../device/reads/use-account-id';
import { setRosterNews } from '../../device/state/set-roster-news';
import { useGameParts } from '../../device/use-game-parts';
import { NAME_RULE } from './constants';
import { useChooseAvatar } from './use-choose-avatar';

type FormProps = ComponentProps<typeof AvatarCreateForm>;

type NewAvatar = Parameters<FormProps['onCreate']>[0];

type SentAvatar = DeviceInputs['server']['createAvatar']['input'];

export function AvatarCreatePage() {
  const parts = useGameParts();
  const device = parts.device;
  const accountID = useAccountID() ?? '';
  const queryClient = useQueryClient();
  const choice = useChooseAvatar();

  // A send whose answer got lost makes no second avatar when the player sends it again. A changed
  // form is another request, because the server answers a repeated one with the avatar it made.
  const [sent, setSent] = useState<ReadonlyArray<SentAvatar>>([]);

  // an earlier send may have made it, when the page that sent it got no answer
  const readIsOwnName = async (name: string) => {
    const queryKey = [SERVER_KEY, 'listAvatars', accountID];

    await queryClient.refetchQueries({ queryKey });

    const listed = queryClient.getQueryData<DeviceOutputs['server']['listAvatars']>(queryKey);

    return (
      listed?.kind === 'answered' &&
      listed.value.some((avatar) => avatar.name.toLowerCase() === name.toLowerCase())
    );
  };

  const creation = useMutation({
    networkMode: 'always',
    mutationFn: async (avatar: NewAvatar): Promise<FormProps['errors']> => {
      if (!NAME_RULE.test(avatar.name)) {
        return { name: 'A name has 3 to 16 letters, and nothing else' };
      }

      const before = sent.find((form) => form.name === avatar.name && form.way === avatar.way);

      const input = before ?? {
        requestID: crypto.randomUUID(),
        name: avatar.name,
        way: avatar.way,
      };

      if (!before) {
        setSent([...sent, input]);
      }

      const answer = await device.server.createAvatar({ accountID, input });

      if (answer.kind === 'answered' && answer.value.kind === 'created') {
        parts.recordEvent({ name: 'avatar_created' });

        await queryClient.invalidateQueries({ queryKey: [SERVER_KEY, 'listAvatars'] });

        setSent([]);

        const made = answer.value.avatar;

        // the avatar exists by now, so this form has nothing left to do
        choice.choose(made.avatarID, (message) => {
          setRosterNews(`${made.name} was made. ${message}`);

          parts.address.open('/avatars');
        });
      }

      const isTaken = answer.kind === 'answered' && answer.value.kind === 'name-taken';
      const isOwn = isTaken ? await readIsOwnName(avatar.name) : false;

      if (isOwn) {
        return { name: 'You already have an avatar with that name' };
      }

      return buildErrors(answer, avatar.way);
    },
  });

  const errors = creation.isError ? { form: 'Something went wrong' } : creation.data;

  return (
    <AvatarCreateForm
      errors={errors ?? {}}
      isPending={creation.isPending || choice.isPending}
      onCreate={(avatar) => {
        creation.mutate(avatar);
      }}
    />
  );
}

type Answer = DeviceOutputs['server']['createAvatar'];

function buildErrors(answer: Answer, way: NewAvatar['way']): FormProps['errors'] {
  return match(answer)
    .with({ kind: 'answered', value: { kind: 'created' } }, () => ({}))
    .with({ kind: 'answered', value: { kind: 'name-taken' } }, () => ({
      name: 'An avatar with that name already exists',
    }))
    .with({ kind: 'answered', value: { kind: 'too-many' } }, (full) => ({
      way: `You already hold ${full.value.most} ${way === 'self-found' ? 'Self-Found' : 'Trade'} avatars`,
    }))
    .with({ kind: 'no-answer' }, () => ({
      form: 'Making an avatar needs a connection. Try again once you are online.',
    }))
    .with({ kind: 'session-expired' }, () => ({ form: 'Sign in again to make an avatar.' }))
    .with({ kind: 'app-outdated' }, () => ({ form: 'This game is too old. Reload to update it.' }))
    .with({ kind: 'not-found' }, () => ({ form: 'Something went wrong' }))
    .exhaustive();
}
