import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '@vers/game';
import { createGameClient } from '@vers/game-http';
import { createClientOptions } from '@vers/service-http';
import { statNames } from '@vers/stats/names';
import { startTestSigner } from '@vers/test-signer';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { startServices } from '../start-services';
import { seedAvatars } from './seed-avatars';

test('it finds only the current owner of a live avatar after game restart', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const root = mkdtempSync(join(tmpdir(), 'vers-owner-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const file = join(root, 'game.db');

  const keys = await generateKeyPair('Ed25519', { extractable: true });

  const accounts = [await exportSPKI(keys.publicKey)];
  const settings = ctx.gameBoot.settings;

  const publicKeys = {
    ...settings.publicKeys,
    services: { ...settings.publicKeys.services, accounts },
  };

  const boot = { ...ctx.gameBoot, settings: { ...settings, file, publicKeys } };

  const first = await main(boot);

  await first.stop();

  seedAvatars(file);

  const game = await main(boot);

  onTestFinished(game.stop);

  const signingKey = await exportPKCS8(keys.privateKey);

  const urls = { GAME_URL: game.url.origin };

  const options = createClientOptions(
    { ...boot, settings: { ...settings, service: 'accounts', signingKey, urls } },
    'game',
  );

  const readAccountID = createGameClient(options, statNames).readAccountID;

  await expect(readAccountID('a')).resolves.toStrictEqual({ kind: 'found', accountID: 'ada' });
  await expect(readAccountID('b')).resolves.toStrictEqual({ kind: 'not-found' });
  await expect(readAccountID('missing')).resolves.toStrictEqual({ kind: 'not-found' });

  const signer = await startTestSigner({
    clock: boot.clock,
    port: 0,
    gameKeys: publicKeys.services.game,
    callsToGame: { readAccountID },
  });

  onTestFinished(signer.stop);

  const ada = signer.startSession('ada');
  const input = { feature: 'trial', by: 'a', key: 'one', moves: [] };

  const yes = await signer.signYes(ada, input);

  expect(yes.kind).toBe('signed');

  const deleted = await signer.signYes(ada, { ...input, by: 'b' });

  expect(deleted.kind).toBe('not-yours');

  const other = await signer.signYes(signer.startSession('ben'), input);

  expect(other.kind).toBe('not-yours');

  signer.endSession(ada.sessionID);

  const ended = await signer.signYes(ada, input);

  expect(ended.kind).toBe('signed-out');
});
