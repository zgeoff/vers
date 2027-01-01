import { useQuery } from '@tanstack/react-query';
import type { DeviceOutputs } from '@vers/device-contract';
import { SERVER_KEY } from '../constants';
import { useGameParts } from '../use-game-parts';
import { useAccountID } from './use-account-id';
import { useDeviceRead } from './use-device-read';

type Avatars = DeviceOutputs['listAvatars'];

interface AvatarList {
  // undefined until it is known
  readonly avatars: Avatars | undefined;

  // what the account has beyond this device is known, so a new avatar can be made
  readonly isComplete: boolean;

  // nothing is saved here, and the game didn't say which avatars there are
  readonly hasFailed: boolean;
}

const ASK_AGAIN_MS = 10_000;

// The account's avatars. With no connection, the ones that are saved on this device.
export function useAvatarList(): AvatarList {
  const device = useGameParts().device;
  const accountID = useAccountID() ?? '';
  const saved = useDeviceRead({ key: ['listAvatars'], read: (link) => link.listAvatars() });

  const listed = useQuery({
    queryKey: [SERVER_KEY, 'listAvatars', accountID],
    enabled: accountID !== '',
    networkMode: 'always',
    queryFn: () => device.server.listAvatars({ accountID }),
    refetchInterval: (query) => (query.state.data?.kind === 'answered' ? false : ASK_AGAIN_MS),
  });

  if (saved.data === undefined) {
    return { avatars: undefined, isComplete: false, hasFailed: false };
  }

  if (listed.data?.kind === 'answered') {
    return {
      avatars: joinAvatars(listed.data, saved.data),
      isComplete: true,
      hasFailed: false,
    };
  }

  // an account can have avatars that this device has never opened
  if (accountID !== '' && saved.data.length === 0) {
    return { avatars: undefined, isComplete: false, hasFailed: listed.data !== undefined };
  }

  return { avatars: saved.data, isComplete: false, hasFailed: false };
}

type Listed = DeviceOutputs['server']['listAvatars'];

// A level that is saved here counts play that the server hasn't been sent yet. An avatar that
// another tab made since the server answered is saved here, and the answer lacks it.
function joinAvatars(listed: Extract<Listed, { kind: 'answered' }>, saved: Avatars): Avatars {
  const levels = new Map(saved.map((avatar) => [avatar.avatarID, avatar.level]));
  const listedIDs = new Set(listed.value.map((avatar) => avatar.avatarID));

  return [
    ...listed.value.map((avatar) => ({
      avatarID: avatar.avatarID,
      name: avatar.name,
      way: avatar.way,
      level: levels.get(avatar.avatarID) ?? avatar.level,
    })),
    ...saved.filter((avatar) => !listedIDs.has(avatar.avatarID)),
  ];
}
