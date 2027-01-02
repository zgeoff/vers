import { expect, jest, onTestFinished, test } from 'bun:test';
import { servePortCalls } from '../ports/serve-port-calls';
import { openLocalWorkers } from './open-local-workers';

interface GameCalls {
  readonly listAvatars: (player: null) => Promise<ReadonlyArray<string>>;
}

interface FeatureCalls {
  readonly call: (player: null, sent: string) => Promise<string>;
}

function setupTest() {
  const errors = new EventTarget();

  const openings = { game: 0, features: 0 };

  const refused = new Set<string>();

  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  // each answers a call with its own name, its turn among the workers of its service, and the call
  const openWorker = (service: 'features' | 'game', isSilent = false) => {
    openings[service] += 1;

    const turn = openings[service];

    return {
      addEventListener: errors.addEventListener.bind(errors),
      postMessage: (_message: unknown, [port]: Array<MessagePort>) => {
        if (!port) {
          return;
        }

        const served = servePortCalls(port, (name) =>
          refused.has(name)
            ? Promise.reject(new Error('NOT_FOUND'))
            : Promise.resolve(`${service} ${turn} ${name}`),
        );

        onTestFinished(served.stop);

        if (service === 'game') {
          port.postMessage({ kind: 'account', accountID: 'account-1' });
        }

        if (!isSilent) {
          port.postMessage({ service, release: 'build-1', startedAtMs: 1 });
        }
      },
      terminate: () => {},
    };
  };

  const troubles: Array<string | null> = [];
  const faults: Array<unknown> = [];

  const parts = {
    openWorker,
    writeTrouble: (trouble: string | null) => {
      troubles.push(trouble);
    },
    recordFault: (fault: unknown) => {
      faults.push(fault);
    },
    gameCalls: { listAvatars: true },
    featureCalls: { call: true },
  };

  return {
    parts,
    troubles,
    faults,
    openings,
    refused,
    openWorker,
    failWorkers: () => errors.dispatchEvent(new ErrorEvent('error', { message: 'broken' })),
  };
}

test('it names the account, and sends the calls of the screens and of the save to each worker', async () => {
  const ctx = setupTest();

  const workers = await openLocalWorkers<GameCalls, FeatureCalls>(ctx.parts);

  const answers: Array<unknown> = await Promise.all([
    workers.game.listAvatars(),
    workers.findFeatures()?.call('sell'),
    workers.save.readFeatures(),
    workers.save.makeCopy(new Uint8Array()),
    workers.save.loadSave(new Blob()),
  ]);

  expect({ accountID: workers.accountID, answers }).toStrictEqual({
    accountID: 'account-1',
    answers: [
      { kind: 'answered', value: 'game 1 listAvatars' },
      { kind: 'answered', value: 'features 1 call' },
      'features 1 readFile',
      'game 1 makeCopy',
      'game 1 loadSave',
    ],
  });
});

test('it answers null when the worker does not answer a call about the save', async () => {
  const ctx = setupTest();

  ctx.refused.add('loadSave');

  const workers = await openLocalWorkers<GameCalls, FeatureCalls>(ctx.parts);
  const answer = await workers.save.loadSave(new Blob());

  expect(answer).toBeNull();
});

test('it asks the worker that took the place of a silent one', async () => {
  const ctx = setupTest();

  const workers = await openLocalWorkers<GameCalls, FeatureCalls>({
    ...ctx.parts,
    openWorker: (service) =>
      ctx.openWorker(service, service === 'features' && ctx.openings.features === 0),
  });

  jest.advanceTimersByTime(10_000);

  const answers: Array<unknown> = await Promise.all([
    workers.findFeatures()?.call('sell'),
    workers.save.readFeatures(),
  ]);

  expect(answers).toStrictEqual([
    { kind: 'answered', value: 'features 2 call' },
    'features 2 readFile',
  ]);
});

test('it rejects when the game fails to start, and says so', async () => {
  const ctx = setupTest();
  const opening = openLocalWorkers<GameCalls, FeatureCalls>(ctx.parts);

  ctx.failWorkers();

  await expect(opening).rejects.toThrow();

  expect(ctx.troubles.at(-1)).toBe('failed');

  expect(ctx.faults).toContainEqual(
    new Error('The offline game worker is failed', { cause: 'broken' }),
  );
});

test('it records a fault for features that fail, and the game still plays', async () => {
  const ctx = setupTest();

  await openLocalWorkers<GameCalls, FeatureCalls>({
    ...ctx.parts,
    openWorker: (service) => {
      if (service === 'features') {
        throw new Error('The browser refuses it');
      }

      return ctx.openWorker(service);
    },
  });

  expect(ctx.troubles.at(-1)).toBeNull();

  expect(ctx.faults).toContainEqual(
    new Error('The offline features worker is failed', { cause: 'The browser refuses it' }),
  );
});

test('it throws at once when the worker of the game cannot be opened', () => {
  const ctx = setupTest();

  expect(() =>
    openLocalWorkers<GameCalls, FeatureCalls>({
      ...ctx.parts,
      openWorker: () => {
        throw new Error('The browser refuses it');
      },
    }),
  ).toThrow();
});
