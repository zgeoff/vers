import { expect, test } from 'bun:test';
import * as rules from '@vers/rules';
import type { LoadedRules } from '../types';
import { createLoadedRules } from './create-loaded-rules';

test('it reads a version again until its file is here, and once from then on', async () => {
  const reads: Array<number> = [];
  let answer: LoadedRules = { kind: 'not-here' };

  const files = createLoadedRules({
    prepare: () => Promise.resolve({ kind: 'ready' }),
    load: (number) => {
      reads.push(number);

      return Promise.resolve(answer);
    },
  });

  const missing = await files.load(2);

  answer = { kind: 'loaded', rules };

  const first = await files.load(2);
  const second = await files.load(2);

  expect({ kinds: [missing.kind, first.kind, second.kind], reads }).toStrictEqual({
    kinds: ['not-here', 'loaded', 'loaded'],
    reads: [2, 2],
  });
});

test('it prepares a version again until its file is here, and once from then on', async () => {
  const asked: Array<string> = [];
  let kind: 'ready' | 'not-available' = 'not-available';

  const files = createLoadedRules({
    load: () => Promise.resolve({ kind: 'not-here' }),
    prepare: (version) => {
      asked.push(version.fileHash);

      return Promise.resolve({ kind });
    },
  });

  const version = {
    number: 2,
    contentVersion: 'one',
    fileHash: 'first',
    lowestAppNumber: 1,
    goodForMs: 1000,
  };

  const missing = await files.prepare(version);

  kind = 'ready';

  const first = await files.prepare(version);
  const second = await files.prepare(version);

  await files.prepare({ ...version, fileHash: 'other' });

  expect({ kinds: [missing.kind, first.kind, second.kind], asked }).toStrictEqual({
    kinds: ['not-available', 'ready', 'ready'],
    asked: ['first', 'first', 'other'],
  });
});

test('it prepares a version again once its file is gone', async () => {
  let prepares = 0;

  const files = createLoadedRules({
    load: () => Promise.resolve({ kind: 'not-here' }),
    prepare: () => {
      prepares += 1;

      return Promise.resolve({ kind: 'ready' });
    },
  });

  const version = {
    number: 2,
    contentVersion: 'one',
    fileHash: 'first',
    lowestAppNumber: 1,
    goodForMs: 1000,
  };

  await files.prepare(version);
  await files.load(2);
  await files.prepare(version);

  expect(prepares).toBe(2);
});
