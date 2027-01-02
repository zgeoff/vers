import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DeviceInputs, DeviceOutputs } from '@vers/device-contract';
import type { ComponentProps } from 'react';
import { useEffect, useState } from 'react';
import { match } from 'ts-pattern';
import { GameLink } from '../../address/game-link';
import { AvatarCreateForm } from '../../avatars';
import { WAY_TITLES } from '../../avatars/constants';
import { SERVER_KEY } from '../../device/constants';
import { useAccountID } from '../../device/reads/use-account-id';
import { setRosterNews } from '../../device/state/set-roster-news';
import type { NewAvatar, PlayKind, WayToPlay } from '../../device/types';
import { useGameParts } from '../../device/use-game-parts';
import { useOnline } from '../../device/use-online';
import { collectUnavailable } from './collect-unavailable';
import { NAME_RULE } from './constants';
import { useChooseAvatar } from './use-choose-avatar';

type FormProps = ComponentProps<typeof AvatarCreateForm>;

type SentAvatar = DeviceInputs['server']['createAvatar']['input'];

// the page's own kind of play comes first
const OFFERED_WAYS: Readonly<Record<PlayKind, ReadonlyArray<WayToPlay>>> = {
  account: ['trade', 'self-found', 'offline'],
  offline: ['offline', 'trade', 'self-found'],
};

export function AvatarCreatePage() {
  const parts = useGameParts();
  const device = parts.device;
  const play = parts.play;
  const isOnline = useOnline();
  const accountID = useAccountID() ?? '';
  const queryClient = useQueryClient();
  const choice = useChooseAvatar();

  // A send whose answer got lost makes no second avatar when the player sends it again. A changed
  // form is another request, because the server answers a repeated one with the avatar it made.
  const [sent, setSent] = useState<ReadonlyArray<SentAvatar>>([]);

  // the form that a page of the other kind of play handed over
  const [handed, setHanded] = useState<NewAvatar | null>(null);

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

      if ((avatar.way === 'offline') !== (play.kind === 'offline')) {
        play.createOther(avatar);

        return {};
      }

      // nothing that a local game pays can ever be traded
      const way = avatar.way === 'offline' ? 'self-found' : avatar.way;
      const before = sent.find((form) => form.name === avatar.name && form.way === way);
      const input = before ?? { requestID: crypto.randomUUID(), name: avatar.name, way };

      if (!before) {
        setSent([...sent, input]);
      }

      const answer = await device.server.createAvatar({ accountID, input });

      if (answer.kind === 'answered' && answer.value.kind === 'created') {
        parts.recordEvent({ name: 'avatar_created' });

        await queryClient.invalidateQueries({ queryKey: [SERVER_KEY, 'listAvatars'] });

        setSent([]);

        const made = answer.value.avatar;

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

  const mutate = creation.mutate;

  useEffect(() => {
    // strict mode mounts twice, and the first mount would lose the form
    const timer = setTimeout(() => {
      const avatar = accountID === '' ? null : play.takeNewAvatar();

      if (avatar !== null) {
        setHanded(avatar);
        mutate(avatar);
      }
    }, 0);

    return () => {
      clearTimeout(timer);
    };
  }, [accountID, mutate, play]);

  const errors = creation.isError ? { form: 'Something went wrong' } : creation.data;

  return (
    <AvatarCreateForm
      key={handed === null ? 'empty' : 'handed'}
      errors={errors ?? {}}
      initial={handed}
      isPending={accountID === '' || creation.isPending || choice.isPending}
      onCreate={(avatar) => {
        mutate(avatar);
      }}
      unavailable={collectUnavailable({ play, isOnline })}
      ways={OFFERED_WAYS[play.kind]}
    >
      {play.localSave && <GameLink to="/settings">Load a save from another device</GameLink>}
    </AvatarCreateForm>
  );
}

type Answer = DeviceOutputs['server']['createAvatar'];

function buildErrors(answer: Answer, way: WayToPlay): FormProps['errors'] {
  return match(answer)
    .with({ kind: 'answered', value: { kind: 'created' } }, () => ({}))
    .with({ kind: 'answered', value: { kind: 'name-taken' } }, () => ({
      name: 'An avatar with that name already exists',
    }))
    .with({ kind: 'answered', value: { kind: 'too-many' } }, (full) => ({
      way: `You already hold ${full.value.most} ${WAY_TITLES[way]} avatars`,
    }))
    .with({ kind: 'no-answer' }, () => ({
      form: 'Making an avatar needs a connection. Try again once you are online.',
    }))
    .with({ kind: 'session-expired' }, () => ({ form: 'Sign in again to make an avatar.' }))
    .with({ kind: 'app-outdated' }, () => ({
      form: 'This game is too old. Update the game, then try again.',
    }))
    .with({ kind: 'not-found' }, () => ({ form: 'Something went wrong' }))
    .exhaustive();
}
