import { expect, onTestFinished, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { featuresShape } from '@vers/feature/tables';
import { gameShape } from '@vers/play/tables';
import * as rules from '@vers/rules';
import { PLAY_FORMAT } from '@vers/rules/contract';
import { buildGoldContent } from '@vers/rules/fixtures';
import { StorageError, openFile } from '@vers/sqlite';
import type { FileShape } from '@vers/sqlite';
import type { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { createTrustingReplay } from '../create-trusting-replay';
import { openSavedAccount } from '../open-saved-account';
import { saveShape } from '../tables';
import { createDiskFolders } from '../test-utils/create-disk-folders';
import { loadSave } from './load-save';
import { makeCopy } from './make-copy';
import { packSave } from './pack-save';
import type { SavedFile } from './types';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'load-save-'));
  const folders = createDiskFolders(root);

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  // the files of a new save, where each one can first be changed
  const createFiles = async (
    change: (all: ReturnType<typeof openBunEngine>['all'], name: string) => void = () => {},
  ): Promise<ReadonlyArray<SavedFile>> => {
    const folder = await folders.createEmpty();

    const files = ([featuresShape, gameShape, saveShape] satisfies Array<FileShape>).map(
      (shape) => {
        const engine = folder.files.open(shape.name);
        const opened = openFile(engine, shape);

        invariant(opened.kind === 'opened');

        if (shape.name === 'save.db') {
          openSavedAccount(opened.file, randomBytes);
        }

        change(engine.all, shape.name);

        const bytes = new Uint8Array(folder.files.readBytes(shape.name));

        return { name: shape.name, bytes };
      },
    );

    await folder.remove();

    return files;
  };

  return {
    folders,
    createFiles,
    createCopy: async () => {
      const files = await createFiles();

      return makeCopy(
        {
          folders,
          clock: { now: () => 1000 },
          random: randomBytes,
          replay: createTrustingReplay(() => Promise.resolve(rules)),
        },
        files,
      );
    },
    loadSave: (file: Blob, given: Partial<Parameters<typeof loadSave>[0]> = {}) =>
      loadSave(
        {
          folders,
          image: {
            rulesFile: {
              hash: 'own',
              source: 'own source',
              results: { shape: 1, lowestAppNumber: 1, chains: [], lastStates: {} },
            },
            content: buildGoldContent(),
          },
          clock: { now: () => 1000 },
          random: randomBytes,
          replay: createTrustingReplay(() => Promise.resolve(rules)),
          ...given,
        },
        file,
      ),
    compress: (content: Uint8Array<ArrayBuffer> | string) => {
      const packed = new Blob([content]).stream().pipeThrough(new CompressionStream('gzip'));

      return new Response(packed).blob();
    },
    decompress: (file: Blob) =>
      new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).bytes(),
    countFolders: () => readdirSync(root).length,
  };
}

test('it makes a downloaded save the current one, and leaves no other folder', async () => {
  const ctx = setupTest();

  const file = await ctx.createCopy();
  const answer = await ctx.loadSave(file);

  expect(answer).toStrictEqual({ kind: 'loaded' });
  expect(ctx.folders.readCurrent()).toBeString();
  expect(ctx.countFolders()).toBe(1);
});

test('it refuses a file that is no save', async () => {
  const ctx = setupTest();

  const answer = await ctx.loadSave(new Blob(['a picture']));

  expect(answer).toStrictEqual({ kind: 'refused', why: 'not-a-save' });
  expect(ctx.folders.readCurrent()).toBeNull();
});

test.each([
  ['something else', '{"name":"x"}\nrest', 'not-a-save'],
  ['a later format', '{"version":2,"parts":[]}\n', 'newer'],
  ['a header that names no file', '{"version":1,"files":[]}\n', 'damaged'],
] as const)('it refuses a compressed file with %s', async (_name, text, why) => {
  const ctx = setupTest();

  const file = await ctx.compress(text);
  const answer = await ctx.loadSave(file);

  expect(answer).toStrictEqual({ kind: 'refused', why });
  expect(ctx.folders.readCurrent()).toBeNull();
});

test('it refuses a save that was cut short', async () => {
  const ctx = setupTest();

  const file = await ctx.createCopy();
  const answer = await ctx.loadSave(file.slice(0, file.size - 100));

  expect(answer).toStrictEqual({ kind: 'refused', why: 'damaged' });
});

test('it refuses bytes after the last file', async () => {
  const ctx = setupTest();

  const file = await ctx.createCopy();
  const plain = await ctx.decompress(file);
  const longer = await ctx.compress(new Uint8Array([...plain, 1]));
  const answer = await ctx.loadSave(longer);

  expect(answer).toStrictEqual({ kind: 'refused', why: 'damaged' });
});

test('it refuses a file whose bytes differ from its hash', async () => {
  const ctx = setupTest();

  const file = await ctx.createCopy();
  const bytes = await ctx.decompress(file);

  bytes.set([1], bytes.length - 50);

  const changed = await ctx.compress(Uint8Array.from(bytes));
  const answer = await ctx.loadSave(changed);

  expect(answer).toStrictEqual({ kind: 'refused', why: 'damaged' });
});

test('it refuses a file under the name of another', async () => {
  const ctx = setupTest();

  const files = await ctx.createFiles();

  const swapped = files.map((file) => {
    const other = files.find(
      (candidate) => candidate.name !== file.name && candidate.name !== 'save.db',
    );

    return file.name === 'save.db' || !other ? file : { name: file.name, bytes: other.bytes };
  });

  const packed = await packSave(swapped);
  const answer = await ctx.loadSave(packed);

  expect(answer).toStrictEqual({ kind: 'refused', why: 'cannot-open' });
  expect(ctx.countFolders()).toBe(0);
});

test('it refuses a file from a later release', async () => {
  const ctx = setupTest();

  const files = await ctx.createFiles((all, name) => {
    if (name === 'game.db') {
      all('PRAGMA user_version=999', []);
    }
  });

  const packed = await packSave(files);
  const answer = await ctx.loadSave(packed);

  expect(answer).toStrictEqual({ kind: 'refused', why: 'newer' });
});

test('it refuses the features of another save', async () => {
  const ctx = setupTest();

  const files = await ctx.createFiles((all, name) => {
    if (name === 'features.db') {
      all("INSERT INTO feature_rows VALUES ('shop', 'a stranger', 'row', '{}', NULL)", []);
    }
  });

  const packed = await packSave(files);
  const answer = await ctx.loadSave(packed);

  expect(answer).toStrictEqual({ kind: 'refused', why: 'cannot-open' });
});

test('it says that the storage is full, and keeps the current save', async () => {
  const ctx = setupTest();

  const file = await ctx.createCopy();

  const answer = await ctx.loadSave(file, {
    folders: {
      ...ctx.folders,
      makeCurrent: () => Promise.reject(new StorageError('The storage is full')),
    },
  });

  expect(answer).toStrictEqual({ kind: 'refused', why: 'no-room' });
  expect(ctx.folders.readCurrent()).toBeNull();
  expect(ctx.countFolders()).toBe(0);
});

test('it takes the code of a loaded save out, and keeps the rules of the app', async () => {
  const ctx = setupTest();

  const files = await ctx.createFiles((all, name) => {
    if (name === 'game.db') {
      all("INSERT INTO play_contents VALUES ('1', ?)", [
        JSON.stringify({ ...buildGoldContent(), contentVersion: '1' }),
      ]);

      all('INSERT INTO play_released_content VALUES (1, ?)', [JSON.stringify(buildGoldContent())]);

      all(
        "INSERT INTO play_rules_files VALUES ('own', 'changed'), ('other', 'a stranger wrote it')",
        [],
      );

      all('INSERT INTO play_rules_versions VALUES (1, ?, ?, 1, ?, 1, 2)', [
        'other',
        '1',
        PLAY_FORMAT,
      ]);

      all('INSERT INTO play_rules_versions VALUES (2, ?, ?, 1, ?, 2, NULL)', [
        'own',
        '1',
        PLAY_FORMAT,
      ]);
    }
  });

  const packed = await packSave(files);

  await ctx.loadSave(packed);

  const current = ctx.folders.readCurrent();

  invariant(current !== null);

  const folder = ctx.folders.openFolder(current);
  const engine = folder.files.open('game.db');
  const sources = engine.all('SELECT hash, source FROM play_rules_files ORDER BY hash', []);
  const formats = engine.all('SELECT play_format FROM play_rules_versions ORDER BY number', []);

  folder.close();

  expect(sources).toStrictEqual([
    { hash: 'other', source: '' },
    { hash: 'own', source: 'own source' },
  ]);

  expect(formats).toStrictEqual([{ play_format: 0 }, { play_format: PLAY_FORMAT }]);
});

test('it refuses a save with a trigger that could put its own code back', async () => {
  const ctx = setupTest();

  const files = await ctx.createFiles((all, name) => {
    if (name === 'game.db') {
      all(
        "CREATE TRIGGER mine AFTER UPDATE ON play_rules_files BEGIN UPDATE play_rules_files SET source = 'mine'; END",
        [],
      );
    }
  });

  const packed = await packSave(files);
  const answer = await ctx.loadSave(packed);

  expect(answer).toStrictEqual({ kind: 'refused', why: 'damaged' });
  expect(ctx.folders.readCurrent()).toBeNull();
});

test('it refuses a save that the game could not start on', async () => {
  const ctx = setupTest();

  const files = await ctx.createFiles((all, name) => {
    if (name === 'game.db') {
      all("INSERT INTO play_contents VALUES ('1', '{}')", []);
      all('INSERT INTO play_released_content VALUES (1, ?)', [JSON.stringify(buildGoldContent())]);
      all("INSERT INTO play_rules_files VALUES ('own', '')", []);
      all("INSERT INTO play_rules_versions VALUES (1, 'own', '1', 1, ?, 1, NULL)", [PLAY_FORMAT]);
    }
  });

  const packed = await packSave(files);
  const answer = await ctx.loadSave(packed);

  expect(answer).toStrictEqual({ kind: 'refused', why: 'cannot-open' });
  expect(ctx.folders.readCurrent()).toBeNull();
});

test('it never replaces the save once the load took too long', async () => {
  const ctx = setupTest();

  const file = await ctx.createCopy();

  const times = [0];

  const answer = await ctx.loadSave(file, { clock: { now: () => times.shift() ?? 30_001 } });

  expect(answer).toStrictEqual({ kind: 'refused', why: 'cannot-open' });
  expect(ctx.folders.readCurrent()).toBeNull();
  expect(ctx.countFolders()).toBe(0);
});
