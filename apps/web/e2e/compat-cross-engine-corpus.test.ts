import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CorpusCaseDigest } from '@vers/idle-core/corpus/run-corpus';
import * as z from 'zod';
import { expect, test } from '../src/test-utils/test';
import { checkCorpusMismatch } from '../src/test-utils/verify/check-corpus-mismatch';

test('it matches the Bun corpus digests in this browser engine', async ({
  page,
  browserName,
}, testInfo) => {
  const corpusDigestsSchema = z.array(z.object({ digest: z.string(), id: z.string() }));
  const corpusDir = path.join(import.meta.dirname, '..', '.corpus');
  const bundlePath = path.join(corpusDir, 'bundle.js');
  const bunDigestsPath = path.join(corpusDir, 'bun-digests.json');

  const bunDigestsRaw = await readFile(bunDigestsPath, 'utf8');

  const bunDigests: ReadonlyArray<CorpusCaseDigest> = corpusDigestsSchema.parse(
    JSON.parse(bunDigestsRaw),
  );

  const bundleSource = await readFile(bundlePath, 'utf8');

  await page.goto('/');
  await page.addScriptTag({ content: bundleSource });

  const browserDigests = await page.evaluate(() => globalThis.runCorpus());

  try {
    expect(browserDigests).toStrictEqual(bunDigests);
  } catch {
    await checkCorpusMismatch({ browserDigests, browserName, bunDigests, page }, testInfo);
  }
});
