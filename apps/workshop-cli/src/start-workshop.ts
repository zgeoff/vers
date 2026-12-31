import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createDiskDrafts } from '@vers/drafts-disk';
import { createToolsClient } from '@vers/game-http';
import { createLocalContent } from '@vers/local-game';
import type { LocalContent } from '@vers/local-game';
import { isContentDocument } from '@vers/rules/contract';
import { readWorkingCopy } from '@vers/scripts/read-working-copy';
import { runRulesBuild } from '@vers/scripts/run-rules-build';
import { openBunEngine } from '@vers/sqlite-bun';
import { createWorkshopRouter } from '@vers/workshop';
import woods from '@vers/workshop/woods.json';
import { systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { createLiveContent } from './create-live-content';
import type { LiveGame } from './types';

interface WorkshopOptions {
  // holds the drafts and the local game's file, and is .workshop at the repo's root by default
  readonly folder?: string | undefined;

  // the game that content is published to, which is a local one in the folder by default
  readonly game?: LocalContent;

  // reaches a running game in place of the local one
  readonly liveGame?: LiveGame | undefined;
}

// Both fronts start the workshop here, so that the page and the commands read the same drafts and
// publish to the same game.
export async function startWorkshop(options: WorkshopOptions = {}) {
  const folder = options.folder ?? resolve(import.meta.dir, '../../../.workshop');

  const code = await readWorkingCopy();

  const startingContent: object = woods;

  invariant(isContentDocument(startingContent));

  let building: ReturnType<typeof runRulesBuild> | undefined;

  // only a command that reaches the game needs the file that a release would ship
  const buildRulesFile = () => {
    building ??= runRulesBuild();

    return building;
  };

  const live = options.liveGame && createLiveContent(createOperatorClient(options.liveGame));

  const game =
    options.game ??
    live ??
    createLocalContent({
      openEngine: () => {
        mkdirSync(folder, { recursive: true });

        return openBunEngine(join(folder, 'game.db'));
      },
      buildRulesFile,
      startingContent,
      random: (byteCount) => crypto.getRandomValues(new Uint8Array(byteCount)),
      clock: systemClock,
    });

  const router = createWorkshopRouter({
    code,
    drafts: createDiskDrafts(join(folder, 'drafts')),
    content: game.content,
    readFileHash: async () => {
      const own = await buildRulesFile();

      return own.hash;
    },
    loadRulesFile: async (hash) => {
      // a publish asks for the released file alone, so a checkout whose rules don't build can still
      // publish
      const own = await building;

      const source = own?.hash === hash ? own.source : await game.readRulesFile(hash);

      const received = new Bun.CryptoHasher('sha256').update(source).digest('hex');

      invariant(received === hash, 'The rules file differs from its hash');

      const encoded = Buffer.from(source).toString('base64');

      const exported: unknown = await import(`data:text/javascript;base64,${encoded}`);

      return exported;
    },
  });

  return { code, router };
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
