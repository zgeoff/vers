import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createDiskDrafts } from '@vers/drafts-disk';
import { createToolsClient } from '@vers/game-http';
import { createTrustingReplay, yesSigner } from '@vers/local-game';
import { isContentDocument } from '@vers/rules/contract';
import { createLiveGame } from '@vers/scripts/create-live-game';
import type { ReachedGame } from '@vers/scripts/create-live-game';
import { importRules } from '@vers/scripts/import-rules';
import { readWorkingCopy } from '@vers/scripts/read-working-copy';
import { runRulesBuild } from '@vers/scripts/run-rules-build';
import { openBunEngine } from '@vers/sqlite-bun';
import { createLiveContent, startWorkshop } from '@vers/workshop/start';
import { systemClock } from '@zgeoff/std';

// The folder holds the drafts and the local game's file, and is .workshop at the repo's root by
// default.
export async function startApp(givenFolder: string | undefined) {
  const folder = givenFolder ?? resolve(import.meta.dir, '../../../.workshop');
  const live = createLiveGame();

  const liveGame = createLiveContent(async () => {
    const reached = await live.open();

    return createOperatorClient(reached);
  });

  const workshop = startWorkshop({
    code: await readWorkingCopy(),
    drafts: createDiskDrafts(join(folder, 'drafts')),
    runRulesBuild,
    importRules,
    game: undefined,
    liveGame,
    writeNote: (text) => {
      process.stderr.write(text);
    },
    local: {
      openEngine: () => {
        mkdirSync(folder, { recursive: true });

        return openBunEngine(join(folder, 'game.db'));
      },
      replay: createTrustingReplay(importRules),
      signer: yesSigner,
      random: (byteCount) => crypto.getRandomValues(new Uint8Array(byteCount)),
      clock: systemClock,
    },
  });

  return { ...workshop, stop: live.stop };
}

function createOperatorClient(game: ReachedGame) {
  return createToolsClient(
    {
      from: 'operator',
      origin: new URL(game.url).origin,
      privateKey: game.operatorKey,
      clock: systemClock,
      send: game.send,
      readTrace: () => {},
    },
    isContentDocument,
  );
}
