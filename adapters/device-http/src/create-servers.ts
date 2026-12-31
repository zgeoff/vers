import type { GameAnswer, PlayPorts } from '@vers/device';
import type { ServerCalls } from '@vers/device-contract';
import { createTokenSender } from './accounts/create-token-sender';
import { signYes } from './accounts/sign-yes';
import type { AccountsRoute } from './accounts/types';
import { createFeatureClient } from './create-feature-client';
import { createGameClient } from './create-game-client';
import type { GameClientOptions, LinkOptions } from './types';

interface ServersOptions extends Pick<GameClientOptions, 'statNames'> {
  // the site's own address, such as https://versidle.com
  readonly origin: string;
  readonly send: LinkOptions['send'];
  readonly sendWithSession: AccountsRoute['send'];
  readonly clock: AccountsRoute['clock'];
  readonly session: PlayPorts['session'];
}

interface Servers extends Pick<PlayPorts, 'openGame'> {
  readonly server: ServerCalls;
}

// Every call that leaves the device goes through the web service: the device's own, and its screens'.
export function createServers(options: ServersOptions): Servers {
  const clock = options.clock;
  const accounts = { url: `${options.origin}/api/accounts`, clock, send: options.sendWithSession };
  const sendAs = createTokenSender({ accounts, send: options.send });

  const openGame: PlayPorts['openGame'] = (accountID) =>
    createGameClient({
      url: `${options.origin}/api/game`,
      clock,
      send: sendAs(accountID),
      statNames: options.statNames,
    });

  const openFeatures = (accountID: string) =>
    createFeatureClient({
      url: `${options.origin}/api/features`,
      clock,
      send: sendAs(accountID),
    });

  const callAsPlayer = async <Value>(
    call: (accountID: string) => Promise<GameAnswer<Value>>,
  ): Promise<GameAnswer<Value>> => {
    const session = await options.session.readSession();

    return session ? call(session.accountID) : { kind: 'session-expired' };
  };

  return {
    openGame,
    server: {
      listAvatars: () => callAsPlayer((id) => openGame(id).listAvatars()),
      createAvatar: (input) => callAsPlayer((id) => openGame(id).createAvatar(input)),
      renameAvatar: (input) => callAsPlayer((id) => openGame(id).renameAvatar(input)),
      deleteAvatar: (input) => callAsPlayer((id) => openGame(id).deleteAvatar(input)),
      readRewards: (input) => callAsPlayer((id) => openGame(id).readRewards(input)),
      readGoods: (input) => callAsPlayer((id) => openGame(id).readGoods(input)),
      callFeature: (input) => callAsPlayer((id) => openFeatures(id).call(input)),
      signYes: (input) => callAsPlayer(() => signYes(accounts, input)),
    },
  };
}
