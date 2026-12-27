import { expect, test } from 'bun:test';
import { gameShape } from '@vers/game-tables';
import type { FileShape } from '@vers/sqlite';
import { readRowTypes } from './read-row-types';

test('it generates separate query types from the final strict schema in stable order', async () => {
  const shape: FileShape = {
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-create',
        up: (all) => {
          all('CREATE TABLE play_z(id INTEGER PRIMARY KEY, bytes BLOB NOT NULL) STRICT', []);
          all('CREATE TABLE play_a("a-b" REAL, title TEXT NOT NULL) STRICT', []);
        },
      },
      {
        number: 2,
        name: 'ledger-create',
        up: (all) => {
          all('CREATE TABLE ledger_rows(id TEXT PRIMARY KEY, total INT) STRICT', []);
        },
      },
      {
        number: 3,
        name: 'play-add',
        up: (all) => {
          all('ALTER TABLE play_z ADD COLUMN extra TEXT', []);
        },
      },
    ],
  };

  const rows = await readRowTypes(shape);

  expect(rows).toStrictEqual({
    play: `type Generated<T> = {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
};

export interface PlayTables {
  play_a: {
    'a-b': number | null;
    title: string;
  };
  play_z: {
    id: Generated<number>;
    bytes: Uint8Array;
    extra: string | null;
  };
}
`,
    ledger: `export interface LedgerTables {
  ledger_rows: {
    id: string;
    total: number | null;
  };
}
`,
    reports: 'export type ReportsTables = object;\n',
  });

  const again = await readRowTypes(shape);

  expect(again).toStrictEqual(rows);
});

test.each([
  ['CREATE TABLE play_a(id TEXT)', 'STRICT'],
  ['CREATE TABLE alien(id INTEGER) STRICT', 'owner'],
])('it refuses %s', async (statement, reason) => {
  await expect(
    readRowTypes({
      ...gameShape,
      migrations: [
        {
          number: 1,
          name: 'play-test',
          up: (all) => {
            all(statement, []);
          },
        },
      ],
    }),
  ).rejects.toThrow(reason);
});

test('it distinguishes defaulted and computed fields for query writes', async () => {
  const rows = await readRowTypes({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-test',
        up: (all) => {
          all(
            'CREATE TABLE play_test(id INTEGER PRIMARY KEY, n INT NOT NULL DEFAULT 3, doubled INT AS (n*2) STORED, plus INT AS (n+1)) STRICT',
            [],
          );

          all('INSERT INTO play_test DEFAULT VALUES', []);

          expect(() => all('INSERT INTO play_test(doubled) VALUES (1)', [])).toThrow();
        },
      },
    ],
  });

  expect(rows['play']).toContain('id: Generated<number>');
  expect(rows['play']).toContain('n: Generated<number>');
  expect(rows['play']).toContain('doubled: GeneratedAlways<number | null>');
  expect(rows['play']).toContain('plus: GeneratedAlways<number | null>');
});

test('it requires a non-null column whose default is null', async () => {
  const rows = await readRowTypes({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-default',
        up: (all) => {
          all('CREATE TABLE play_defaults(n INT NOT NULL DEFAULT NULL) STRICT', []);

          expect(() => all('INSERT INTO play_defaults DEFAULT VALUES', [])).toThrow();
        },
      },
    ],
  });

  expect(rows['play']).toContain('n: number;');
});
