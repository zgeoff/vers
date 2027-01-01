import { expect, test } from 'bun:test';
import type { Replay } from '../types';
import { reportStops } from './report-stops';

function setupTest() {
  const faults: Array<unknown> = [];

  const report = (replay: Partial<Replay>) =>
    reportStops(
      {
        play: () => Promise.reject(new Error('Unexpected call')),
        playChains: () => Promise.reject(new Error('Unexpected call')),
        ...replay,
      },
      (fault: unknown) => {
        faults.push(fault);
      },
    );

  return { faults, report };
}

test('it reports a new version whose chains crash the rules', async () => {
  const ctx = setupTest();
  const replay = ctx.report({ playChains: () => Promise.resolve({ kind: 'stopped' }) });

  const answer = await replay.playChains({ hash: 'file', source: '' }, []);

  expect({ answer, faults: ctx.faults }).toStrictEqual({
    answer: { kind: 'stopped' },
    faults: [new Error('The replay service stopped on the chains of a new rules version')],
  });
});

test.each(['match', 'busy', 'unknown'] as const)(
  'it reports nothing when the chains answer %s',
  async (kind) => {
    const ctx = setupTest();
    const replay = ctx.report({ playChains: () => Promise.resolve({ kind }) });

    const answer = await replay.playChains({ hash: 'file', source: '' }, []);

    expect({ answer, faults: ctx.faults }).toStrictEqual({ answer: { kind }, faults: [] });
  },
);
