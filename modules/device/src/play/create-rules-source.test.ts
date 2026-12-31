import { expect, test } from 'bun:test';
import { buildOfflineGame } from '../test-utils/build-offline-game';
import type { GameClient, PlayPorts } from '../types';
import { createRulesSource } from './create-rules-source';

interface Given {
  readonly session: Awaited<ReturnType<PlayPorts['session']['readSession']>>;
  readonly answer: Awaited<ReturnType<GameClient['readRulesFile']>>;
}

function setupTest(given: Given) {
  const asked: Array<unknown> = [];

  const readSource = createRulesSource({
    session: { readSession: () => Promise.resolve(given.session) },
    openGame: (accountID) => ({
      ...buildOfflineGame(),
      readRulesFile: (input) => {
        asked.push({ accountID, ...input });

        return Promise.resolve(given.answer);
      },
    }),
  });

  return { asked, readSource };
}

test('it reads a rules file as the player who is signed in', async () => {
  const ctx = setupTest({
    session: { accountID: 'ada', deviceID: 'd', isCurrent: () => true },
    answer: { kind: 'answered', value: { source: 'rules' } },
  });

  const source = await ctx.readSource('hash');

  expect({ source, asked: ctx.asked }).toStrictEqual({
    source: 'rules',
    asked: [{ accountID: 'ada', fileHash: 'hash' }],
  });
});

test('it returns null when the game gives no answer', async () => {
  const ctx = setupTest({
    session: { accountID: 'ada', deviceID: 'd', isCurrent: () => true },
    answer: { kind: 'no-answer' },
  });

  const source = await ctx.readSource('hash');

  expect(source).toBeNull();
});

test('it asks the game nothing while nobody is signed in', async () => {
  const ctx = setupTest({
    session: null,
    answer: { kind: 'answered', value: { source: 'rules' } },
  });

  const source = await ctx.readSource('hash');

  expect({ source, asked: ctx.asked }).toStrictEqual({ source: null, asked: [] });
});
