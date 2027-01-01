import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createDiskDrafts } from '@vers/drafts-disk';
import { createToolsClient } from '@vers/game-http';
import { trustingReplay, yesSigner } from '@vers/local-game';
import { isContentDocument } from '@vers/rules/contract';
import { createLiveGame } from '@vers/scripts/create-live-game';
import type { ReachedGame } from '@vers/scripts/create-live-game';
import { importRules } from '@vers/scripts/import-rules';
import { readWorkingCopy } from '@vers/scripts/read-working-copy';
import { runRulesBuild } from '@vers/scripts/run-rules-build';
import { openBunEngine } from '@vers/sqlite-bun';
import type { Game } from '@vers/workshop';
import { createLiveContent, startWorkshop } from '@vers/workshop/start';
import { systemClock } from '@zgeoff/std';

interface AppOptions {
  // holds the drafts and the local game's file, and is .workshop at the repo's root by default, where
  // the commands find the same drafts
  readonly folder?: string | undefined;

  // the game that content is published to, which is a local one in the folder by default
  readonly game?: Game | undefined;

  // publishes to the live game in place of any other
  readonly isLive?: boolean | undefined;
}

export async function startApp(options: AppOptions = {}) {
  const folder = options.folder ?? resolve(import.meta.dir, '../../../.workshop');
  const live = createLiveGame();

  const liveGame = createLiveContent(async () => {
    const reached = await live.open();

    return createOperatorClient(reached);
  });

  return startWorkshop({
    code: await readWorkingCopy(),
    drafts: createDiskDrafts(join(folder, 'drafts')),
    runRulesBuild,
    importRules,
    game: options.isLive === true ? liveGame : options.game,
    liveGame,
    writeNote: (text) => {
      process.stdout.write(text);
    },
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

function createOperatorClient(game: ReachedGame) {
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
