import { isDeepStrictEqual } from 'node:util';
import { startFeaturesLink } from '@vers/features/link';
import { createGameClient } from '@vers/game-http';
import { startGameLink } from '@vers/game/link';
import { buildYes, createTrustingReplay, openSavedAccount, startLocalGame } from '@vers/local-game';
import { startLocalFeatures } from '@vers/local-game/features';
import { image } from '@vers/local-game/image';
import { saveShape } from '@vers/local-game/tables';
import type { ContentInput } from '@vers/play';
import type { BuiltRulesFile } from '@vers/play/contract';
import { gameShape } from '@vers/play/tables';
import { createFightPlayer } from '@vers/replay/core';
import { importRules } from '@vers/scripts/import-rules';
import { createClientOptions, startListener } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { openFile } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { ASK_EVERY_MS } from '../constants';
import type { observePeers } from '../observations/observe-peers';
import { createLocalReleases } from '../releases/create-local-releases';

interface LocalParts {
  readonly content: ContentInput['document'];
  readonly lootRoot: Uint8Array;
  readonly random: (size: number) => Uint8Array;
  readonly recordProof: ReturnType<typeof observePeers>['recordProof'];
}

// The completely offline game's two workers, each started as the simulator starts a service. Only
// their links, their files and their clock differ from a browser's.
export function createLocalServices(parts: LocalParts) {
  const engine = openBunEngine(':memory:');

  // the game closes the save once it has read it, and a restart reads the same save again
  const save: Engine = { all: engine.all, close: () => {} };
  const opened = openFile(save, saveShape);

  if (opened.kind !== 'opened') {
    throw new Error(`save ${opened.kind}`);
  }

  // the save keeps the loot root that an online world's keys have, so one seed drops the same in both
  const saved = openSavedAccount(opened.file, (size) =>
    size === parts.lootRoot.length ? parts.lootRoot : new Uint8Array(size).fill(1),
  );

  // what the app was built with, which an update replaces
  const built: { rulesFile: BuiltRulesFile; content: ContentInput['document'] } = {
    rulesFile: image.rulesFile,
    content: parts.content,
  };

  const trusting = createTrustingReplay(importRules);
  const playFight = createFightPlayer(importRules);
  const wrongProofs: Array<string> = [];
  let yeses = 0;

  const replay: typeof trusting = {
    ...trusting,

    // nothing offline replays a fight, so the simulator checks that a replay would prove the same
    play: async (fight) => {
      const proof = await trusting.play(fight);
      const played = await playFight(fight);

      if (!isDeepStrictEqual(proof, played)) {
        wrongProofs.push(fight.entry.id);
      }

      parts.recordProof(fight, proof);

      return proof;
    },
  };

  return {
    accountID: saved.accountID,
    wrongProofs,

    // named by a count, because the world's random bytes have to go to the same uses as online
    signYes: (avatarID: string, nowMs: number) => {
      yeses += 1;

      const consent = buildYes(avatarID, new TextEncoder().encode(String(yeses)), nowMs);

      return { kind: 'signed' as const, consent };
    },
    createReleases: (release: Omit<Parameters<typeof createLocalReleases>[0], 'built'>) =>
      createLocalReleases({ ...release, built }),
    saveEngine: engine,
    stop: () => {
      engine.close();
    },
    game: {
      main: (boot: Boot) => {
        const file = openEngine(boot);

        // the simulator watches the tables from before the game starts, so they have to exist by then
        openFile(file, gameShape);

        return startListener(boot, (link) =>
          startLocalGame({
            files: { open: (name) => (name === saveShape.name ? save : file) },
            createLink: () =>
              startGameLink(link, () => Promise.resolve({ kind: 'live', isQA: false })),
            image: built,
            replay,
            random: parts.random,
            clock: boot.clock,
            reportError: (error) => {
              boot.reportError?.(error);
            },
          }),
        );
      },
    },
    features: {
      main: (boot: Boot) =>
        startListener(boot, (link) =>
          startLocalFeatures({
            files: { open: () => openEngine(boot) },
            link: startFeaturesLink(link),
            game: createGameClient(createClientOptions(boot, 'game'), statNames),
            clock: boot.clock,
            askEveryMs: ASK_EVERY_MS,
          }),
        ),
    },
  };
}

function openEngine(boot: Boot) {
  if (!boot.openEngine) {
    throw new Error('The simulator holds the files');
  }

  return boot.openEngine(boot.settings.file);
}
