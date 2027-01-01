import { createAccountsClient } from '@vers/accounts-http';
import { createKeysClient } from '@vers/keys-http';
import { startGame } from '@vers/play';
import type { ContentInput } from '@vers/play';
import { gameShape } from '@vers/play/tables';
import { createReplayClient } from '@vers/replay-http';
import {
  createClientOptions,
  createPlayerRoutes,
  createServiceRoutes,
  runService,
  startListener,
} from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { reportUnexpectedError, startTelemetry } from '@vers/telemetry-otel';
import { image } from '../tmp/image';
import { serviceCallers } from './constants';
import { createConsentVerifier } from './create-consent-verifier';
import { createPlayersRouter } from './create-players-router';
import { createServicesRouter } from './create-services-router';
import { createToolsRouter } from './create-tools-router';
import { faucets } from './faucets.generated';

const DAY_LIMIT_MS = 86_400_000;

type Content = ContentInput['document'];

type Limits = Parameters<typeof startGame>[0]['limits'];

export function main(
  boot: Boot,
  random = secureRandom,
  content: Content = image.content,
  trialLimits: Limits = {},
) {
  const settings = boot.settings;
  const signer = createConsentVerifier(settings.publicKeys.yeses);

  boot.beginStep?.('file');
  const opened = openFile((boot.openEngine ?? openBunEngine)(settings.file), gameShape);

  if (opened.kind !== 'opened') {
    throw new Error(`file ${opened.kind}`);
  }

  return startListener(
    boot,
    async (link) => {
      const accounts = createAccountsClient(createClientOptions(boot, 'accounts'));

      const game = await startGame({
        link: {
          open: (calls) => {
            const players = createPlayersRouter(calls.players, accounts.readSession);
            const services = createServicesRouter(calls.services);
            const tools = createToolsRouter(calls.tools);

            return link.open({
              ...createPlayerRoutes(players),
              ...createServiceRoutes({ ...services, ...tools }, serviceCallers),
            });
          },
        },
        file: opened.file,
        keys: createKeysClient(createClientOptions(boot, 'keys')),
        replay: {
          ...createReplayClient(createClientOptions(boot, 'replay'), statNames),
          fightsAtOnce: settings.fightsAtOnce,
        },
        signer,
        limits: { ...faucets, ...trialLimits },
        dayLimitMs: DAY_LIMIT_MS,
        clock: boot.clock,
        random,
        reportError: (error) => {
          boot.reportError?.(error);
        },
      });

      try {
        const result = await game.addFirstVersion({
          ...image,
          content: { kind: 'released', document: content },
        });

        if (result?.kind === 'chain-differs') {
          throw new Error(`Rules differ on ${result.chain}`);
        }

        return game;
      } catch (error) {
        await game.stop();

        throw error;
      }
    },
    opened.file,
  );
}

function secureRandom(byteCount: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(byteCount));
}

if (import.meta.main) {
  await runService('game', main, startTelemetry, reportUnexpectedError);
}
