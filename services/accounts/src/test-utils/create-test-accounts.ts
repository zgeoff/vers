import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract, QAContract } from '@vers/accounts-contract';
import { signServiceToken } from '@vers/caller';
import type { ActingPlayer } from '@vers/caller';
import { buildRPCLink } from '@vers/contract-base';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import type { Clock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { loadPlayerKeys } from '../services/load-player-keys';
import { loadUserKeys } from '../session/load-user-keys';
import { startAccounts } from '../start-accounts';
import { accountsShape } from '../tables';
import { createTestBoot } from './create-test-boot';

interface CreateTestAccountsConfig {
  readonly clock?: Clock;
  readonly path?: string;
  readonly reportError?: (error: unknown) => void;
}

type AccountsClient = RouterContractClient<AccountsContract & { readonly qa: QAContract }>;

export async function createTestAccounts(config: CreateTestAccountsConfig = {}) {
  const test = await createTestBoot(config);

  const engine = openBunEngine(test.boot.settings.file);
  const opened = openFile(engine, accountsShape);

  invariant(opened.kind === 'opened', `the file opens as accounts.db, not ${opened.kind}`);

  const running = await startAccounts(test.boot, {
    settings: test.accounts,
    file: opened.file,
    playerKeys: await loadPlayerKeys(test.accounts),
    userKeys: await loadUserKeys(test.accounts),
  });

  let stopping: Promise<void> | undefined;

  const stop = () => {
    stopping ??= running.stop();

    return stopping;
  };

  const createClient = (player?: ActingPlayer, from: 'game' | 'web' = 'web'): AccountsClient =>
    createORPCClient(
      buildRPCLink({
        origin: 'http://accounts',
        url: '/services',
        headers: async () => {
          const token = await signServiceToken({
            from,
            to: 'accounts',
            nowMs: test.boot.clock.now(),
            player,
            privateKey: test.keys[from].privateKey,
          });

          return { authorization: `Bearer ${token}` };
        },
        fetch: (url, init) => test.app.handle(new Request(url, init)),
      }),
    );

  return {
    app: test.app,
    createClient,
    engine,
    file: opened.file,
    keys: test.keys,
    stop,
    [Symbol.asyncDispose]: stop,
  };
}
