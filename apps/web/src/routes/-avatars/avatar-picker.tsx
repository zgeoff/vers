import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import type { AvatarData } from '@vers/contract-avatar';
import { AVATAR_MODE_CAP } from '@vers/contract-avatar';
import { AvatarRoster } from '@vers/game-client/avatars';
import { ignoreRejection } from '@zgeoff/std';
import { useState } from 'react';
import { buildActiveAvatarQueryOptions } from '../../lib/avatar/build-active-avatar-query-options';
import { useIdleWorkerHandle } from '../../lib/idle/use-idle-worker-handle';
import { avatarSelect } from './avatar-select';
import { findOngoingRunOwner } from './find-ongoing-run-owner';
import type { AvatarSelectResult } from './types';

interface AvatarPickerProps {
  readonly roster: {
    readonly activeAvatarID: null | string;
    readonly avatars: ReadonlyArray<AvatarData>;
  };
}

export function AvatarPicker(props: AvatarPickerProps) {
  const avatarSelectFn = useServerFn(avatarSelect);
  const queryClient = useQueryClient();
  const handle = useIdleWorkerHandle();
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<null | string>(null);

  const handleSelect = async (avatarID: string) => {
    setIsPending(true);
    setMessage(null);

    try {
      const owner = findOngoingRunOwner(handle.activity, handle.avatar);

      if (owner !== null && owner.id !== avatarID) {
        setMessage(`${owner.name} is out on an activity — finish or stop it to switch`);

        return;
      }

      // a successful pick ends in a redirect that useServerFn already navigated to, resolving
      // this call with no value
      const result: AvatarSelectResult | undefined = await avatarSelectFn({ data: { avatarID } });

      if (result === undefined) {
        // the selection changed server-side; the cached roster still names the previous avatar
        // until it refetches
        queryClient.invalidateQueries({
          queryKey: buildActiveAvatarQueryOptions().queryKey,
        });

        return;
      }

      const rejectionMessage =
        result.status === 'activity-locked'
          ? `${result.owningAvatarName} is out on an activity — finish or stop it to switch`
          : 'Something went wrong selecting that avatar';

      setMessage(rejectionMessage);
    } catch {
      setMessage('Something went wrong selecting that avatar');
    } finally {
      setIsPending(false);
    }
  };

  const isAtCap = (['trade', 'self_found'] as const).every(
    (mode) =>
      props.roster.avatars.filter((avatar) => avatar.mode === mode).length >= AVATAR_MODE_CAP,
  );

  return (
    <AvatarRoster
      activeAvatarID={props.roster.activeAvatarID}
      avatars={props.roster.avatars.map((avatar) => ({
        id: avatar.id,
        level: avatar.level,
        name: avatar.name,
        way: avatar.mode === 'self_found' ? 'self-found' : 'trade',
      }))}
      isAtCap={isAtCap}
      isPending={isPending}
      message={message}
      onSelect={(avatarID) => {
        ignoreRejection(handleSelect(avatarID), 'the handler shows a failed selection');
      }}
    />
  );
}
