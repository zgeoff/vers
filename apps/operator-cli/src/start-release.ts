import { resolve } from 'node:path';
import { rulesFileSchema } from '@vers/game-contract';
import { createToolsClient } from '@vers/game-http';
import { playContent, readPublished } from '@vers/play/content-check';
import startingContent from '@vers/play/starting-content.json';
import { isContentDocument, isRules } from '@vers/rules/contract';
import { importRules } from '@vers/scripts/import-rules';
import { readCommitRelation } from '@vers/scripts/read-commit-relation';
import { runRulesBuild } from '@vers/scripts/run-rules-build';
import { systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { checkRelease } from './release/check-release';
import { releaseRules } from './release/release-rules';
import type { ReleaseParts } from './release/types';
import { startGameProxy } from './start-game-proxy';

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

    const parts = await startRelease({ url: game.url, signingKey }, step);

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
}

async function startRelease(game: ReleaseGame, step: 'add' | 'check'): Promise<ReleaseParts> {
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

  const content = tools.content;

  const rulesFile = await runRulesFileBuild();
  const rules = await importRules(rulesFile.source);

  invariant(isRules(rules), 'Expected a rules file');

  const repoContent: object = startingContent;

  invariant(isContentDocument(repoContent));

  return {
    rulesFile,
    content: repoContent,
    readLive: content.readLive,

    // the check before the deploy asks the game that runs now, which has no such call
    readReleasedContent:
      step === 'add'
        ? tools.readReleasedContent
        : () => Promise.resolve({ kind: 'not-found' } as const),
    readPublished: (version) => readPublished(content, version),
    checkContent: (published, document) => playContent(rules, published, document).failures,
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
