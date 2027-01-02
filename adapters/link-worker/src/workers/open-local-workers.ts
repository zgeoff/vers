import type { SaveLoad } from '@vers/device-contract';
import { createPageClient } from '../create-page-client';
import { readPortAccount } from '../read-port-account';
import type { PageClient } from '../types';
import { reportStates } from './report-states';
import { startWorkers } from './start-workers';
import type { StateReports, WorkerStates } from './types';

interface LocalWorkersParts<GameCalls, FeatureCalls> extends StateReports {
  readonly openWorker: Parameters<typeof startWorkers>[0];
  readonly gameCalls: Readonly<Record<keyof GameCalls, unknown>>;
  readonly featureCalls: Readonly<Record<keyof FeatureCalls, unknown>>;
}

interface LocalWorkers<GameCalls, FeatureCalls> {
  // the save's one account
  readonly accountID: string;
  readonly game: PageClient<GameCalls>;

  // null when that worker never opened
  readonly findFeatures: () => PageClient<FeatureCalls> | null;

  // each answers null when the worker gave no answer
  readonly save: {
    readonly readFeatures: () => Promise<Uint8Array | null>;
    readonly makeCopy: (features: Uint8Array) => Promise<Blob | null>;
    readonly loadSave: (file: Blob) => Promise<SaveLoad | null>;
  };
}

// Starts the two workers of a completely offline game, and answers once the game plays. It rejects
// when the game can't start, once the player has been told why. It throws at once when the game's
// worker can't be opened, and then the caller has to tell the player.
export function openLocalWorkers<GameCalls, FeatureCalls>(
  parts: LocalWorkersParts<GameCalls, FeatureCalls>,
): Promise<LocalWorkers<GameCalls, FeatureCalls>> {
  const gameOpened = Promise.withResolvers<ReturnType<typeof openGame<GameCalls>>>();
  let features: ReturnType<typeof openFeatures<FeatureCalls>> | null = null;

  const onChange = (states: WorkerStates) => {
    reportStates(parts, states);
  };

  const starting = startWorkers(parts.openWorker, onChange, (service, port) => {
    if (service === 'game') {
      gameOpened.resolve(openGame(port, parts.gameCalls));
    } else {
      // a silent worker is replaced, and the new one has a port of its own
      features = openFeatures(port, parts.featureCalls);
    }
  });

  const finish = async () => {
    await starting;

    const game = await gameOpened.promise;
    const accountID = await game.account;

    return {
      accountID,
      game: game.calls,
      findFeatures: () => features?.calls ?? null,
      save: {
        readFeatures: async () => {
          const answer = await features?.save.readFile();

          return readValue(answer);
        },
        makeCopy: async (copied: Uint8Array) => {
          const answer = await game.save.makeCopy(copied);

          return readValue(answer);
        },
        loadSave: async (file: Blob) => {
          const answer = await game.save.loadSave(file);

          return readValue(answer);
        },
      },
    };
  };

  return finish();
}

// the first value of each is the player, which the worker adds itself
interface GameSaveCalls {
  readonly makeCopy: (player: null, features: Uint8Array) => Promise<Blob>;
  readonly loadSave: (player: null, file: Blob) => Promise<SaveLoad>;
}

// a copy settles play and a load checks three files, which both take longer than a call of the game
const SAVE_CALL_LIMIT_MS = 60_000;

function openGame<Calls>(port: MessagePort, names: Readonly<Record<keyof Calls, unknown>>) {
  return {
    account: readPortAccount(port),
    calls: createPageClient<Calls>(port, names),
    save: createPageClient<GameSaveCalls>(
      port,
      { makeCopy: true, loadSave: true },
      SAVE_CALL_LIMIT_MS,
    ),
  };
}

interface FeaturesSaveCalls {
  readonly readFile: (player: null) => Promise<Uint8Array>;
}

function openFeatures<Calls>(port: MessagePort, names: Readonly<Record<keyof Calls, unknown>>) {
  return {
    calls: createPageClient<Calls>(port, names),
    save: createPageClient<FeaturesSaveCalls>(port, { readFile: true }, SAVE_CALL_LIMIT_MS),
  };
}

function readValue<Value>(
  answer: { readonly kind: string; readonly value?: Value } | undefined,
): Value | null {
  return answer?.value ?? null;
}
