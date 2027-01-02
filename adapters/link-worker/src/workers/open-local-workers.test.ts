import { expect, onTestFinished, test } from 'bun:test';
import { servePortCalls } from '../ports/serve-port-calls';
import { openLocalWorkers } from './open-local-workers';

interface GameCalls {
  readonly listAvatars: (player: null) => Promise<ReadonlyArray<string>>;
}

interface FeatureCalls {
  readonly call: (player: null, sent: string) => Promise<string>;
}

function setupTest() {
  const answers = new Map<string, unknown>([
    ['listAvatars', ['Sage']],
    ['call', 'sold'],
    ['readFile', new Uint8Array([1])],
    ['loadSave', { kind: 'loaded' }],
  ]);

  const errors = new EventTarget();

  return {
    openWorker: (service: 'features' | 'game') => ({
      addEventListener: errors.addEventListener.bind(errors),
      postMessage: (_message: unknown, [port]: Array<MessagePort>) => {
        if (!port) {
          return;
        }

        const served = servePortCalls(port, (name) => {
          const answer = answers.get(name);

          return answer === undefined
            ? Promise.reject(new Error('NOT_FOUND'))
            : Promise.resolve(answer);
        });

        onTestFinished(served.stop);

        if (service === 'game') {
          port.postMessage({ kind: 'account', accountID: 'account-1' });
        }

        port.postMessage({ service, release: 'build-1', startedAtMs: 1 });
      },
      terminate: () => {},
    }),
    failWorkers: () => errors.dispatchEvent(new ErrorEvent('error', { message: 'broken' })),
  };
}

test('it gives the calls of both workers and of the save, and null for a call with no answer', async () => {
  const ctx = setupTest();

  const workers = await openLocalWorkers<GameCalls, FeatureCalls>({
    openWorker: ctx.openWorker,
    onChange: () => {},
    gameCalls: { listAvatars: true },
    featureCalls: { call: true },
  });

  const answers = await Promise.all([
    workers.game.listAvatars(),
    workers.findFeatures()?.call('sell'),
    workers.save.readFeatures(),
    workers.save.loadSave(new Blob()),
    workers.save.makeCopy(new Uint8Array()),
  ]);

  expect({ accountID: workers.accountID, answers }).toStrictEqual({
    accountID: 'account-1',
    answers: [
      { kind: 'answered', value: ['Sage'] },
      { kind: 'answered', value: 'sold' },
      new Uint8Array([1]),
      { kind: 'loaded' },
      null,
    ],
  });
});

test('it throws when the game fails to start', async () => {
  const ctx = setupTest();

  const opening = openLocalWorkers<GameCalls, FeatureCalls>({
    openWorker: ctx.openWorker,
    onChange: () => {},
    gameCalls: { listAvatars: true },
    featureCalls: { call: true },
  });

  ctx.failWorkers();

  await expect(opening).rejects.toThrow();
});
