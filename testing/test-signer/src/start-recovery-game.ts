import assert from 'node:assert/strict';
import { join } from 'node:path';
import { unbuilt } from '@vers/caller';
import { createGameClient } from '@vers/game-http';
import { startGame } from '@vers/play';
import type { GameCalls, GameParts } from '@vers/play';
import { gameShape } from '@vers/play/tables';
import { createClientOptions, createServiceRequest, startListener } from '@vers/service-http';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { startTestSigner } from './start-test-signer';

interface GameServiceParts {
  readonly createConsentVerifier: (keys: ReadonlyArray<string>) => GameParts['signer'];
  readonly createGameRoutes: (calls: GameCalls) => unknown;
}

export async function startRecoveryGame(
  root: string,
  service: GameServiceParts,
  onFinish: (stop: () => Promise<void>) => void,
) {
  const file = join(root, 'game.db');
  const clock = { now: () => 100_000 };

  const signer = await startTestSigner({
    clock,
    port: 0,
    gameKeys: [],
    callsToGame: { readAccountID: () => Promise.resolve({ kind: 'found', accountID: 'ada' }) },
  });

  onFinish(signer.stop);

  const keys = await generateKeyPair('Ed25519', { extractable: true });

  const features = [await exportSPKI(keys.publicKey)];
  const services = { accounts: [], game: [], features, operator: [], publisher: [], release: [] };

  const settings = {
    service: 'game' as const,
    port: 0,
    file,
    release: 'test',
    threads: 1,
    fightsAtOnce: 1,
    root: new Uint8Array(),
    urls: {},
    publicKeys: { ...signer.publicKeys, services },
  };

  const boot = { settings, clock, hostname: '127.0.0.1' };
  const limits = { trial: [] };

  const start = () => {
    const opened = openFile(openBunEngine(file), gameShape);

    assert.ok(opened.kind === 'opened');

    return startListener(
      boot,
      (link) =>
        startGame({
          file: opened.file,
          clock,
          limits,
          link: { open: (calls) => link.open(service.createGameRoutes(calls)) },
          random: unbuilt,
          dayLimitMs: null,
          signer: service.createConsentVerifier(signer.publicKeys.yeses),
          replay: { play: unbuilt, playChains: unbuilt, fightsAtOnce: 1 },
          keys: { readStageKey: unbuilt, readCraftKey: unbuilt, readNodeKey: unbuilt },
        }),
      opened.file,
    );
  };

  const opened = openFile(openBunEngine(file), gameShape);

  assert.ok(opened.kind === 'opened');

  const item = {
    id: 'drop',
    class: 'weapon',
    rarity: 'common',
    base: 'old',
    baseLines: [{ stat: 'bleeding/chance' as const, amount: 10 }],
    affixes: [],
    madeFrom: [],
  };

  try {
    const storage = await import('@vers/ledger');

    const ledger = storage.createLedger(
      opened.file,
      {
        readInUse: () => [],
        readCounted: unbuilt,
        readCraftKey: unbuilt,
        makeCrafted: unbuilt,
        createGrantID: unbuilt,
        isSigned: unbuilt,
      },
      { limits, clock, retired: [], statNames },
    );

    opened.file.run((tx) => {
      const account = ledger.transaction(tx);

      account.addAvatar('a', 'trade');

      account.submit({
        key: 'seed',
        moves: [{ kind: 'mint', to: 'a', items: [item], counts: [] }],
      });
    });
  } finally {
    opened.file.close();
  }

  const signingKey = await exportPKCS8(keys.privateKey);

  const connect = (origin: string) => {
    const peer = {
      clock,
      settings: {
        ...settings,
        service: 'features' as const,
        signingKey,
        urls: { GAME_URL: origin },
      },
    };

    const client = createGameClient(createClientOptions(peer, 'game'), statNames);

    return {
      async submit(input: unknown) {
        const request = await createServiceRequest(peer, 'game', 'submit', { json: input });

        return fetch(request);
      },
      avatar: client.openAvatarLedger('a'),
      ledger: client.openLedger('trial'),
      read: client.readCompletion,
    };
  };

  return { start, signer, connect, item };
}
