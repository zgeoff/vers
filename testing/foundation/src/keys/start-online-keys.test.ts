import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSavedAccount } from '@vers/local-game';
import { saveShape } from '@vers/local-game/tables';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { startOnlineKeys } from './start-online-keys';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-online-keys-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const openSave = (name: string) => {
    const opened = openFile(openBunEngine(join(folder, name)), saveShape);

    assert.ok(opened.kind === 'opened');

    onTestFinished(opened.file.close);

    return opened.file;
  };

  return { openSave };
}

test.each([
  { call: 'readStageKey', subject: 'b'.repeat(64) },
  { call: 'readCraftKey', subject: `${'c'.repeat(64)}:0:blade` },
  { call: 'readNodeKey', subject: '0_0' },
] as const)('it gives the key that a saved account gives through $call', async (row) => {
  const ctx = setupTest();

  const online = await startOnlineKeys(new Uint8Array(32).fill(7));

  onTestFinished(online.stop);

  const saved = openSavedAccount(ctx.openSave('save.db'), (byteCount) =>
    new Uint8Array(byteCount).fill(7),
  );

  const expected = await online.keys[row.call]('ada', row.subject);

  await expect(saved[row.call]('ada', row.subject)).resolves.toStrictEqual(expected);
});
