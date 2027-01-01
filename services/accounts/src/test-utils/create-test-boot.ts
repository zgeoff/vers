import type { AccountsSettings, Boot } from '@vers/service-http';
import { resolveTestJWTKeyPair } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import type { Clock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { createTestKeys } from './create-test-keys';

interface CreateTestBootConfig {
  readonly clock?: Clock;
  readonly path?: string;
  readonly reportError?: (error: unknown) => void;
  readonly stopListener?: () => Promise<void>;
}

// what the service starts with, and a way to call it that opens no port
export async function createTestBoot(config: CreateTestBootConfig = {}) {
  const keys = await createTestKeys();
  const users = await resolveTestJWTKeyPair();

  const accounts: AccountsSettings = {
    API_IDENTIFIER: 'service-accounts-test',
    EMAIL_FROM: 'noreply@transactional.versidle.com',
    JWT_SIGNING_PRIVKEY: users.privateKeyPEM,
    PLAYER_TOKEN_SIGNING_KEY: keys.player.privateKey,
    RESEND_API_KEY: 'test-resend-api-key',
    YES_SIGNING_KEY: keys.yes.privateKey,
  };

  let handler: ((request: Request) => Promise<Response>) | undefined;

  const boot: Boot = {
    clock: config.clock ?? systemClock,
    listen: (handle) => {
      handler = handle;

      return {
        url: new URL('http://accounts'),
        stop: config.stopListener ?? (() => Promise.resolve()),
      };
    },
    reportError: config.reportError,
    settings: {
      service: 'accounts',
      port: 1,
      release: 'test',
      file: config.path ?? ':memory:',
      publicKeys: {
        players: [],
        yeses: [],
        services: {
          game: [keys.game.publicKey],
          web: [keys.web.publicKey],
          features: [],
          operator: [],
          release: [],
        },
      },
      fightsAtOnce: 1,
      threads: 1,
      root: new Uint8Array(),
      urls: {},
      accounts,
    },
    startWatchdog: () => () => {},
  };

  const sendRequest = (request: Request) => {
    invariant(handler, 'the service listens');

    return handler(request);
  };

  return { accounts, app: { handle: sendRequest }, boot, keys };
}
