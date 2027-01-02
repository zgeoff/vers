import type { GameClient } from '@vers/device';
import type { ServerCalls } from '@vers/device-contract';
import type { GameParts } from '@vers/play/contract';
import { buildYes } from '../build-yes';

type SentFeatureCall = Parameters<ServerCalls['callFeature']>[0]['input'];

interface LocalServerParts extends Pick<GameParts, 'clock' | 'random'> {
  readonly accountID: string;
  readonly game: GameClient;
  readonly callFeature: (sent: SentFeatureCall) => ReturnType<ServerCalls['callFeature']>;
}

// What the screens ask of a server, answered by the game and the features on this device. The one
// account of the save is always the one that plays, and its player signs nothing.
export function createLocalServer(parts: LocalServerParts): ServerCalls {
  const game = parts.game;

  const callAs = <Answer>(accountID: string, call: () => Promise<Answer>) =>
    accountID === parts.accountID ? call() : Promise.resolve({ kind: 'session-expired' } as const);

  return {
    listAvatars: (sent) => callAs(sent.accountID, () => game.listAvatars()),
    createAvatar: (sent) => callAs(sent.accountID, () => game.createAvatar(sent.input)),
    renameAvatar: (sent) => callAs(sent.accountID, () => game.renameAvatar(sent.input)),
    deleteAvatar: (sent) => callAs(sent.accountID, () => game.deleteAvatar(sent.input)),
    readRewards: (sent) => callAs(sent.accountID, () => game.readRewards(sent.input)),
    readGoods: (sent) => callAs(sent.accountID, () => game.readGoods(sent.input)),
    readNames: (sent) => callAs(sent.accountID, () => game.readNames(sent.input)),
    callFeature: (sent) => callAs(sent.accountID, () => parts.callFeature(sent.input)),
    signYes: (sent) =>
      callAs(sent.accountID, () =>
        Promise.resolve({
          kind: 'answered' as const,
          value: buildYes(sent.input.by, parts.random(16), parts.clock.now()),
        }),
      ),
  };
}
