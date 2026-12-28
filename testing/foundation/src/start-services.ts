import type { Clock } from '@vers/caller';
import type { Listening, Settings } from '@vers/link-http';
import { main as startAccountsService } from '@vers/service-accounts';
import { main as startFeaturesService } from '@vers/service-features';
import { main as startGameService } from '@vers/service-game';
import { main as startKeysService } from '@vers/service-keys';
import { main as startReplayService } from '@vers/service-replay';
import { buildWebHealth, makeForwarder } from '@vers/web/forwarding';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';

export async function startServices(clock: Clock) {
  const running: Array<Listening> = [];

  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const publicKey = await exportSPKI(keys.publicKey);

  const stages: Array<string> = [];
  const local = { clock, hostname: '127.0.0.1' };

  const settings: Omit<Settings, 'service'> = {
    port: 0,
    release: 'test',
    file: ':memory:',
    root: new Uint8Array(),
    threads: 1,
    fightsAtOnce: 1,
    urls: {},
    signingKey: await exportPKCS8(keys.privateKey),
    publicKeys: {
      players: [],
      yeses: [],
      services: {
        accounts: [],
        game: [publicKey],
        features: [],
        operator: [],
        publisher: [],
        release: [],
      },
    },
  };

  const stop = async () => {
    for (const service of running.toReversed()) {
      await service.stop();
    }
  };

  try {
    const accountsService = await startAccountsService({
      ...local,
      settings: { ...settings, service: 'accounts' },
    });

    running.push(accountsService);

    const featuresService = await startFeaturesService({
      ...local,
      settings: { ...settings, service: 'features' },
    });

    running.push(featuresService);

    const root = crypto.getRandomValues(new Uint8Array(32));

    const keysService = await startKeysService({
      ...local,
      settings: { ...settings, service: 'keys', root },
    });

    running.push(keysService);

    const replayService = await startReplayService({
      ...local,
      settings: { ...settings, service: 'replay' },
    });

    running.push(replayService);

    const gameBoot = {
      ...local,
      beginStep: (stage: string) => {
        stages.push(stage);
      },
      settings: {
        ...settings,
        service: 'game',
        urls: {
          KEYS_URL: keysService.url.origin,
          REPLAY_URL: replayService.url.origin,
          ACCOUNTS_URL: accountsService.url.origin,
        },
      },
    } as const;

    const gameService = await startGameService(gameBoot);

    running.splice(2, 0, gameService);

    const forward = makeForwarder(
      {
        accounts: accountsService.url.origin,
        game: gameService.url.origin,
        features: featuresService.url.origin,
      },
      clock,
      fetch,
    );

    const health = buildWebHealth('test', clock.now());

    const web = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (request) =>
        new URL(request.url).pathname === '/health'
          ? Response.json(health)
          : forward(request, 'local'),
    });

    return {
      gameBoot,
      root,
      stages,
      urls: [...running.map((service) => service.url), web.url],
      privateKey: keys.privateKey,
      stop: async () => {
        await web.stop(true);

        await stop();
      },
    };
  } catch (error) {
    await stop();

    throw error;
  }
}
