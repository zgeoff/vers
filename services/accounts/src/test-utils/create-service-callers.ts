import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { servicesContract } from '@vers/accounts-contract';
import type { CallingService } from '@vers/caller';
import { createServiceLink } from '@vers/caller/service-client';
import { systemClock } from '@zgeoff/std';
import { createTestAccounts } from './create-test-accounts';

export async function createServiceCallers(now: () => number) {
  const clock = { ...systemClock, now };

  const accounts = await createTestAccounts({ clock });

  const keys = accounts.keys;

  const createCaller = (from: CallingService, privateKey: string) => {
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

  return {
    ...accounts,
    game: createCaller('game', keys.game.privateKey),
    web: createCaller('web', keys.web.privateKey),
    stranger: createCaller('web', keys.game.privateKey),
    publicKeys: {
      players: [keys.player.publicKey],
      yeses: [keys.yes.publicKey],
      services: { game: [], web: [], features: [], operator: [], release: [] },
    },
  };
}
