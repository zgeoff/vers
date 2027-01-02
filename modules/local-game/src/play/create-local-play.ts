import type { GameClient } from '@vers/device';
import type { LocalSave, ServerCalls } from '@vers/device-contract';
import type { GameParts } from '@vers/play/contract';
import type { Clock } from '@zgeoff/std';
import { createLocalSave } from '../save/create-local-save';
import { createLocalServer } from './create-local-server';

type SaveParts = Parameters<typeof createLocalSave>[0];

interface LocalPlayParts {
  readonly clock: Pick<Clock, 'now' | 'schedule'>;
  readonly random: GameParts['random'];
  readonly workers: {
    readonly accountID: string;
    readonly game: GameClient;

    // null when the worker of the features never opened
    readonly findFeatures: () => {
      readonly call: Parameters<typeof createLocalServer>[0]['callFeature'];
    } | null;
    readonly save: Pick<SaveParts, 'loadSave' | 'makeCopy' | 'readFeatures'>;
  };

  // opens a page of the device for the save, which sends the fights that the game lacks
  readonly openPage: () => { readonly calls: Pick<SaveParts, 'sendAll'> };
}

interface LocalPlay {
  readonly server: ServerCalls;
  readonly save: LocalSave<Blob>;
}

// What a completely offline game answers beside its device: the calls that a server would take, and
// the save that a player downloads and loads. Each app opens the workers and the device its own way.
export function createLocalPlay(parts: LocalPlayParts): LocalPlay {
  const workers = parts.workers;
  const own = parts.openPage();

  return {
    server: createLocalServer({
      accountID: workers.accountID,
      game: workers.game,
      callFeature: (sent) =>
        workers.findFeatures()?.call(sent) ?? Promise.resolve({ kind: 'no-answer' }),
      clock: parts.clock,
      random: parts.random,
    }),
    save: createLocalSave({
      clock: parts.clock,
      sendAll: () => own.calls.sendAll(),
      readFeatures: workers.save.readFeatures,
      makeCopy: workers.save.makeCopy,
      loadSave: workers.save.loadSave,
    }),
  };
}
