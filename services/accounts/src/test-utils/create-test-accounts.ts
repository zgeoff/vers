import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract, QAContract } from '@vers/accounts-contract';
import { signServiceToken } from '@vers/caller';
import type { ActingPlayer } from '@vers/caller';
import { buildRPCLink } from '@vers/contract-base';
import * as mail from '@vers/mail-resend';
import { createServiceRoutes } from '@vers/service-http';
import { openBunEngine } from '@vers/sqlite-bun';
import { systemClock } from '@zgeoff/std';
import type { Clock } from '@zgeoff/std';
import { updateEnv } from '@zgeoff/testing';
import { createAccountsService } from '../create-accounts-service';
import { createTestKeys } from './create-test-keys';

interface CreateTestAccountsConfig {
  readonly clock?: Clock;
  readonly path?: string;
}

type AccountsClient = RouterContractClient<AccountsContract & { readonly qa: QAContract }>;

export async function createTestAccounts(config: CreateTestAccountsConfig = {}) {
  const clock = config.clock ?? systemClock;
  const engine = openBunEngine(config.path ?? ':memory:');

  const keys = await createTestKeys();

  const services = {
    game: [keys.game.publicKey],
    web: [keys.web.publicKey],
    features: [],
    operator: [],
    release: [],
  };

  updateEnv('PLAYER_TOKEN_SIGNING_KEY', keys.player.privateKey);
  updateEnv('YES_SIGNING_KEY', keys.yes.privateKey);
  updateEnv('PUBLIC_KEYS', JSON.stringify({ players: [], yeses: [], services }));

  const service = await createAccountsService({
    clock,
    createServiceRoutes,
    mail,
    openEngine: () => engine,
  });

  const createClient = (player?: ActingPlayer, from: 'game' | 'web' = 'web'): AccountsClient =>
    createORPCClient(
      buildRPCLink({
        origin: 'http://accounts',
        url: '/services',
        headers: async () => {
          const token = await signServiceToken({
            from,
            to: 'accounts',
            nowMs: clock.now(),
            player,
            privateKey: keys[from].privateKey,
          });

          return { authorization: `Bearer ${token}` };
        },
        fetch: (url, init) => service.app.handle(new Request(url, init)),
      }),
    );

  return {
    app: service.app,
    createClient,
    engine,
    file: service.resources.file,
    keys,
    queue: service.resources.queue,
    stop: service.stop,
    [Symbol.asyncDispose]: service.stop,
  };
}
