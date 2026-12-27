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

test.each([
  ['TEXT', '(CAST(NULL AS TEXT))', 'string', 'NOT NULL'],
  ['INTEGER', "'abc'", 'number', 'cannot store'],
  ['INT', '1.5', 'number', 'cannot store'],
  ['TEXT', "X'00'", 'string', 'cannot store'],
  ['BLOB', "'abc'", 'Uint8Array', 'cannot store'],
  ['REAL', "'1_2'", 'number', 'cannot store'],
  ['INT', 'TRUE\u00A0', 'number', 'cannot store'],
])('it requires a value for %s DEFAULT %s', async (type, literal, expected, reason) => {
  const rows = await readRowTypes({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-default',
        up: (all) => {
          all(`CREATE TABLE play_probe(payload ${type} NOT NULL DEFAULT ${literal}) STRICT`, []);

          expect(() => all('INSERT INTO play_probe DEFAULT VALUES', [])).toThrow(reason);
        },
      },
    ],
  });

  expect(rows['play']).toContain(`payload: ${expected};`);
});

test.each([
  ['TEXT', "'it''s;ok'", 'string'],
  ['INTEGER', "'42'", 'number'],
  ['INT', '(-2.0)', 'number'],
  ['REAL', '+.5e1', 'number'],
  ['BLOB', "X'00ff'", 'Uint8Array'],
  ['INT', 'TRUE', 'number'],
  ['INTEGER', '1_000', 'number'],
  ['INT', '0xff', 'number'],
  ['TEXT', "('NULL')", 'string'],
  ['TEXT', '"hello"', 'string'],
  ['TEXT', 'hello', 'string'],
  ['TEXT', 'café', 'string'],
  ['INT', '(\uFEFF 2)', 'number'],
  ['INT', '(/* literal */ 2)', 'number'],
  ['INT', '- /* sign */ 2', 'number'],
  ['INT', '1 CHECK (payload > 0)', 'number'],
])('it allows omission for %s DEFAULT %s', async (type, literal, expected) => {
  const rows = await readRowTypes({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-default',
        up: (all) => {
          all(`CREATE TABLE play_probe(payload ${type} NOT NULL DEFAULT ${literal}) STRICT`, []);
          all('INSERT INTO play_probe DEFAULT VALUES', []);
        },
      },
    ],
  });

  expect(rows['play']).toContain(`payload: Generated<${expected}>;`);
});

test.each([
  ["doc TEXT NOT NULL CHECK (json_type(doc) = 'object')", "'{}'"],
  ["doc INT NOT NULL DEFAULT 'abc'", '7'],
])('it checks the usable default independently of %s', async (sibling, value) => {
  const rows = await readRowTypes({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-default',
        up: (all) => {
          all(
            `CREATE TABLE play_probe(${sibling}, n INT NOT NULL DEFAULT 1 CHECK (n > 0)) STRICT`,
            [],
          );

          all(`INSERT INTO play_probe(doc) VALUES (${value})`, []);
        },
      },
    ],
  });

  expect(rows['play']).toContain('n: Generated<number>;');
});

test('it preserves a checked literal alongside a required field', async () => {
  const rows = await readRowTypes({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-default',
        up: (all) => {
          all(
            'CREATE TABLE play_probe(label TEXT NOT NULL, n INT NOT NULL DEFAULT 1 CHECK (n > 0)) STRICT',
            [],
          );

          all("INSERT INTO play_probe(label) VALUES ('ok')", []);
        },
      },
    ],
  });

  expect(rows['play']).toContain('n: Generated<number>;');
});

test('it requires a default rejected by a check constraint', async () => {
  const rows = await readRowTypes({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-default',
        up: (all) => {
          all('CREATE TABLE play_probe(n INT NOT NULL DEFAULT 0 CHECK (n > 0)) STRICT', []);

          expect(() => all('INSERT INTO play_probe DEFAULT VALUES', [])).toThrow('CHECK');
        },
      },
    ],
  });

  expect(rows['play']).toBe(
    'export interface PlayTables {\n  play_probe: {\n    n: number;\n  };\n}\n',
  );
});

test.each([
  ['INTEGER', '9007199254740993'],
  ['REAL', '1e999'],
])('it requires a safe value for %s DEFAULT %s', async (type, literal) => {
  const rows = await readRowTypes({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-default',
        up: (all) => {
          all(`CREATE TABLE play_probe(n ${type} NOT NULL DEFAULT ${literal}) STRICT`, []);
          all('INSERT INTO play_probe DEFAULT VALUES', []);

          expect(all('SELECT n > 9007199254740991 AS unsafe FROM play_probe', [])).toStrictEqual([
            { unsafe: 1 },
          ]);
        },
      },
    ],
  });

  expect(rows['play']).toContain('n: number;');
});
