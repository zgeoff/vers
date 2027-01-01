import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createDiskDrafts } from '@vers/drafts-disk';
import { createToolsClient } from '@vers/game-http';
import { trustingReplay, yesSigner } from '@vers/local-game';
import { isContentDocument } from '@vers/rules/contract';
import { importRules } from '@vers/scripts/import-rules';
import { readWorkingCopy } from '@vers/scripts/read-working-copy';
import { runRulesBuild } from '@vers/scripts/run-rules-build';
import { openBunEngine } from '@vers/sqlite-bun';
import { createLiveContent, startWorkshop } from '@vers/workshop/start';
import type { LiveGame, WorkshopGame } from '@vers/workshop/start';
import { systemClock } from '@zgeoff/std';

interface AppOptions {
  // holds the drafts and the local game's file, and is .workshop at the repo's root by default, where
  // the commands find the same drafts
  readonly folder?: string | undefined;

  // the game that content is published to, which is a local one in the folder by default
  readonly game?: WorkshopGame;

  // reaches a running game in place of the local one
  readonly liveGame?: LiveGame | undefined;
}

export async function startApp(options: AppOptions = {}) {
  const folder = options.folder ?? resolve(import.meta.dir, '../../../.workshop');
  const live = options.liveGame && createLiveContent(createOperatorClient(options.liveGame));

  return startWorkshop({
    code: await readWorkingCopy(),
    drafts: createDiskDrafts(join(folder, 'drafts')),
    runRulesBuild,
    importRules,
    game: options.game ?? live,
    local: {
      openEngine: () => {
        mkdirSync(folder, { recursive: true });

        return openBunEngine(join(folder, 'game.db'));
      },
      replay: trustingReplay,
      signer: yesSigner,
      random: (byteCount) => crypto.getRandomValues(new Uint8Array(byteCount)),
      clock: systemClock,
    },
  });
}

function createOperatorClient(game: LiveGame) {
  return createToolsClient(
    {
      from: 'operator',
      origin: new URL(game.url).origin,
      privateKey: game.operatorKey,
      clock: systemClock,
      send: (request, timeoutMs) => fetch(request, { signal: AbortSignal.timeout(timeoutMs) }),
      readTrace: () => {},
    },
    isContentDocument,
  );
}
