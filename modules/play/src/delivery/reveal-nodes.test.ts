import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createAvatar } from '../create-avatar';
import { gameShape } from '../tables';
import { seedNodeRecord } from '../test-utils/seed-node-record';
import { revealNodes } from './reveal-nodes';

function setupTest() {
  const player = { accountID: 'one', sessionID: 'session' };
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  assert.ok(opened.kind === 'opened');

  const file = opened.file;

  onTestFinished(() => {
    file.close();
  });

  const made = file.run((tx) =>
    createAvatar(
      tx,
      player,
      { requestID: 'first', name: 'Karnak', way: 'trade' },
      {
        now: () => 42,
        random: (size) => crypto.getRandomValues(new Uint8Array(size)),
        addAvatar: () => {},
      },
    ),
  );

  assert.ok(made.kind === 'created');

  const avatarID = made.avatar.avatarID;
  const asked: Array<string> = [];

  return {
    asked,
    addNodeRecord: (id: string, isCleared: boolean) => {
      file.run((tx) => {
        seedNodeRecord(tx, avatarID, id, isCleared);
      });
    },
    reveal: async (nodeIDs: ReadonlyArray<string>) => {
      const nodes = await revealNodes(
        player,
        { avatarID, nodeIDs: [...nodeIDs] },
        {
          read: file.run,
          run: (_id, work) => Promise.resolve(file.run(work)),
          readNodeKey: (_id, nodeID) => {
            asked.push(nodeID);

            return Promise.resolve({ kind: 'key', key: new Uint8Array(32) });
          },
        },
      );

      return nodes.map((node) => node.id);
    },
  };
}

test('it reveals two steps from the origin, and asks for no key of a hidden node', async () => {
  const ctx = setupTest();

  const revealed = await ctx.reveal(['0_0', '2_-2', '-2_0', '2_1', '3_0', '0_-3']);

  expect({ revealed, asked: ctx.asked }).toStrictEqual({
    revealed: ['0_0', '2_-2', '-2_0'],
    asked: ['0_0', '2_-2', '-2_0'],
  });
});

test('it reveals two steps from a cleared node, and nothing around one only started', async () => {
  const ctx = setupTest();

  ctx.addNodeRecord('8_-4', true);
  ctx.addNodeRecord('-8_4', false);

  const revealed = await ctx.reveal(['10_-6', '8_-2', '10_-3', '11_-4', '-8_4', '-8_5']);

  expect(revealed).toStrictEqual(['10_-6', '8_-2']);
});

test('it reveals no node for an ID in another form or past the edge of the map', async () => {
  const ctx = setupTest();

  ctx.addNodeRecord('33554431_-33554432', true);

  const revealed = await ctx.reveal([
    '01_0',
    '-0_0',
    '0_0_0',
    '1e0_0',
    ' 0_0',
    '33554432_-33554432',
    '33554431_-33554433',
    '33554431_-33554432',
  ]);

  expect(revealed).toStrictEqual(['33554431_-33554432']);
});
