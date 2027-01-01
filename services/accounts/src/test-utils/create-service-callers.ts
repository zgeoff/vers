import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { servicesContract } from '@vers/accounts-contract';
import type { AccountsContract, QAContract } from '@vers/accounts-contract';
import { signServiceToken } from '@vers/caller';
import type { ActingPlayer, CallingService } from '@vers/caller';
import { createServiceLink } from '@vers/caller/service-client';
import { buildRPCTestClient } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import { updateEnv } from '@zgeoff/testing';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { createTestAccounts } from './create-test-accounts';

export async function createServiceCallers(now: () => number) {
  const clock = { ...systemClock, now };

  const player = await createTestKey();
  const yes = await createTestKey();
  const game = await createTestKey();
  const web = await createTestKey();

  const services = {
    game: [game.publicKey],
    web: [web.publicKey],
    features: [],
    operator: [],
    release: [],
  };

  updateEnv('PLAYER_TOKEN_SIGNING_KEY', player.privateKey);
  updateEnv('YES_SIGNING_KEY', yes.privateKey);
  updateEnv('PUBLIC_KEYS', JSON.stringify({ players: [], yeses: [], services }));

  const accounts = await createTestAccounts({ clock });

  const createClient = (from: CallingService, privateKey: string) => {
    const link = createServiceLink(
      servicesContract,
      { to: 'accounts', timeoutMs: 5000 },
      {
        from,
        origin: 'http://accounts',
        privateKey,
        clock,
        send: (request) => accounts.app.handle(request),
        readTrace: () => ({ traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) }),
      },
    );

    const client: RouterContractClient<typeof servicesContract> = createORPCClient(link);

    return client;
  };

  // the original calls, as the web server makes them for a player or for nobody
  const createSignInClient = async (from: 'game' | 'web', acting?: ActingPlayer) => {
    const token = await signServiceToken({
      from,
      to: 'accounts',
      nowMs: now(),
      player: acting,
      privateKey: from === 'web' ? web.privateKey : game.privateKey,
    });

    return buildRPCTestClient<AccountsContract & { readonly qa: QAContract }>(accounts.app, {
      token,
      url: 'http://accounts/services',
    });
  };

  return {
    ...accounts,
    createSignInClient,
    game: createClient('game', game.privateKey),
    web: createClient('web', web.privateKey),
    stranger: createClient('web', game.privateKey),
    publicKeys: {
      players: [player.publicKey],
      yeses: [yes.publicKey],
      services: { ...services, game: [], web: [] },
    },
  };
}

async function createTestKey() {
  const pair = await generateKeyPair('Ed25519', { extractable: true });

  return {
    privateKey: await exportPKCS8(pair.privateKey),
    publicKey: await exportSPKI(pair.publicKey),
  };
}
