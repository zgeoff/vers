import { expect, onTestFinished, test } from 'bun:test';
import * as rules from '@vers/rules';
import { buildGoldContent } from '@vers/rules/fixtures';
import { StorageError } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createTrustingReplay } from './create-trusting-replay';
import { startLocalGame } from './start-local-game';

function setupTest() {
  const links: Array<'open' | 'stopped'> = [];
  const game = openBunEngine(':memory:');
  const save = openBunEngine(':memory:');

  onTestFinished(() => {
    game.close();
    save.close();
  });

  return {
    game,
    links,
    start: (gameFile: Engine) =>
      startLocalGame({
        files: { open: (name) => (name === 'game.db' ? gameFile : save) },
        createLink: () => ({
          open: () => {
            links.push('open');

            return Promise.resolve({
              stop: () => {
                links.push('stopped');

                return Promise.resolve();
              },
            });
          },
        }),
        image: {
          rulesFile: {
            hash: 'first',
            source: 'source of first',
            results: { shape: 1, lowestAppNumber: 1, chains: [], lastStates: {} },
          },
          content: buildGoldContent(),
        },
        replay: createTrustingReplay(() => Promise.resolve(rules)),
        random: (size) => crypto.getRandomValues(new Uint8Array(size)),
        clock: { now: () => 1000 },
        reportError: () => {},
      }),
  };
}

test('it stops the game when the rules of the build cannot be saved', async () => {
  const ctx = setupTest();

  const starting = ctx.start({
    ...ctx.game,
    all: (sql, values) => {
      if (/insert into "play_rules_files"/iu.test(sql)) {
        throw new StorageError('The storage is full');
      }

      return ctx.game.all(sql, values);
    },
  });

  await expect(starting).rejects.toThrow();

  expect(ctx.links).toStrictEqual(['open', 'stopped']);
});
