import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRouterClient } from '@orpc/server';
import { rulesFileSchema } from '@vers/game-contract';
import { createToolsClient } from '@vers/game-http';
import { isContentDocument } from '@vers/rules/contract';
import { readCommitRelation } from '@vers/scripts/read-commit-relation';
import { runRulesBuild } from '@vers/scripts/run-rules-build';
import { systemClock } from '@zgeoff/std';
import { z } from 'zod';
import { createLiveContent } from './create-live-content';
import { createMigratedContent } from './release/create-migrated-content';
import { checkRelease, releaseRules } from './release/release-rules';
import type { ReleaseParts } from './release/release-rules';
import { startGameProxy } from './start-game-proxy';
import { startWorkshop } from './start-workshop';

// the game tries again within 10 seconds, and then plays every recorded chain
const RETRY_WAIT_MS = 15_000;

async function runRelease(step: string | undefined) {
  const signingKey = process.env['RELEASE_SIGNING_KEY'] ?? '';

  if ((step !== 'add' && step !== 'check') || signingKey === '') {
    console.error('Set RELEASE_SIGNING_KEY, and run it with check or add');

    return 1;
  }

  // the programs that this one starts, such as git and flyctl, have no use for the key
  delete process.env['RELEASE_SIGNING_KEY'];
  const givenURL = process.env['RELEASE_GAME_URL'] ?? '';
  const game = givenURL === '' ? await startGameProxy() : { url: givenURL, stop: () => {} };

  // only the proxy signs in to Fly, and it has started
  delete process.env['FLY_API_TOKEN'];

  if (!game) {
    console.error('The game answers no health call');

    // A game that is down needs the release that mends it, so only the step after the deploy fails.
    // That step checks the content too, before it adds anything.
    return step === 'check' ? 0 : 1;
  }

  try {
    // a rerun of an older run would otherwise put its older rules back, or fail on newer content
    const isNewer = await probeNewer(game.url);

    if (isNewer) {
      console.log(JSON.stringify({ kind: 'newer-release' }));

      return 0;
    }

    // the check runs before the deploy, so the live game has yet to migrate its content
    const parts = await startRelease({
      url: game.url,
      signingKey,
      hasMigrated: step === 'add',
    });

    const answer = step === 'add' ? await releaseRules(parts) : await checkRelease(parts);

    console.log(JSON.stringify(answer));

    return ['added', 'is-live', 'passed', 'unchanged'].includes(answer.kind) ? 0 : 1;
  } finally {
    game.stop();
  }
}

const healthSchema = z.object({ release: z.string() });

async function probeNewer(url: string) {
  const reply = await fetch(`${url}/health`, { signal: AbortSignal.timeout(5000) });
  const answer: unknown = await reply.json();

  const health = healthSchema.parse(answer);

  const relation = await readCommitRelation(health.release);

  return relation === 'descendant';
}

interface ReleaseGame {
  readonly url: string;
  readonly signingKey: string;
  readonly hasMigrated: boolean;
}

async function startRelease(game: ReleaseGame): Promise<ReleaseParts> {
  const tools = createToolsClient(
    {
      from: 'release',
      origin: new URL(game.url).origin,
      privateKey: game.signingKey,
      clock: systemClock,
      send: (request, timeoutMs) => fetch(request, { signal: AbortSignal.timeout(timeoutMs) }),
      readTrace: () => {},
    },
    isContentDocument,
  );

  const drafts = join(tmpdir(), 'vers-release-');
  const store = game.hasMigrated ? tools.content : createMigratedContent(tools.content);

  const workshop = await startWorkshop({
    folder: await mkdtemp(drafts),
    game: createLiveContent({ content: store, readRulesFile: tools.readRulesFile }),
  });

  const content = createRouterClient(workshop.router).content;

  return {
    rulesFile: await runRulesFileBuild(),
    readLive: tools.content.readLive,
    checkLiveContent: async () => {
      const live = await content.pull({});

      return content.check({ content: live });
    },
    addVersion: tools.addVersion,
    waitForRetry: () => Bun.sleep(RETRY_WAIT_MS),
  };
}

const recordingSchema = z.object({ results: rulesFileSchema.shape.results });

async function runRulesFileBuild() {
  const file = await runRulesBuild();

  const recorded: unknown = await Bun.file(
    resolve(import.meta.dir, '../../../modules/rules/chains/results.json'),
  ).json();

  const results = recordingSchema.parse(recorded).results;

  return { hash: file.hash, source: file.source, results };
}

if (import.meta.main) {
  process.exitCode = await runRelease(process.argv.at(2));
}
