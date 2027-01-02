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

  // a screen can still show an account that another tab has signed out of
  const callAs = async <Value>(
    accountID: string,
    call: (id: string) => Promise<GameAnswer<Value>>,
  ): Promise<GameAnswer<Value>> => {
    const session = await options.session.readSession();

    return session?.accountID === accountID ? call(accountID) : { kind: 'session-expired' };
  };

  return {
    openGame,
    server: {
      listAvatars: (sent) => callAs(sent.accountID, (id) => openGame(id).listAvatars()),
      createAvatar: (sent) => callAs(sent.accountID, (id) => openGame(id).createAvatar(sent.input)),
      renameAvatar: (sent) => callAs(sent.accountID, (id) => openGame(id).renameAvatar(sent.input)),
      deleteAvatar: (sent) => callAs(sent.accountID, (id) => openGame(id).deleteAvatar(sent.input)),
      readRewards: (sent) => callAs(sent.accountID, (id) => openGame(id).readRewards(sent.input)),
      readGoods: (sent) => callAs(sent.accountID, (id) => openGame(id).readGoods(sent.input)),
      readNames: (sent) => callAs(sent.accountID, (id) => openGame(id).readNames(sent.input)),
      callFeature: (sent) => callAs(sent.accountID, (id) => openFeatures(id).call(sent.input)),
      signYes: (sent) => callAs(sent.accountID, () => signYes(accounts, sent.input)),
    },
  };
}
