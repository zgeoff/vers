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
    play: `interface Generated<T> {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
}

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
  ['INT', '1 CHECK (CAST(payload AS OID)>0)', 'number'],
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

function setupTest() {
  const generated = `interface Generated<T> {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
}`;

  const computed = `interface GeneratedAlways<T> {
  readonly __select__: T;
  readonly __insert__: never;
  readonly __update__: never;
}`;

  const empty = {
    ledger: 'export type LedgerTables = object;\n',
    reports: 'export type ReportsTables = object;\n',
  };

  const buildRows = (fields: Array<string>, helpers: Array<string> = []) => {
    const table = `export interface PlayTables {
  play_probe: {
    ${fields.join('\n    ')}
  };
}
`;

    return {
      play: [helpers.join('\n'), table].filter(Boolean).join('\n\n'),
      ...empty,
    };
  };

  const migration = { number: 1, name: 'play-default' };

  const readProbe = (up: FileShape['migrations'][number]['up']) =>
    readRowTypes({ ...gameShape, migrations: [{ ...migration, up }] });

  return { generated, computed, buildRows, readProbe };
}

test('it requires payload when its default makes a required generated column null', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      'CREATE TABLE play_probe(payload INT NOT NULL DEFAULT 0, derived INT GENERATED ALWAYS AS (NULLIF(payload,0)) STORED NOT NULL) STRICT',
      [],
    );

    expect(() => all('INSERT INTO play_probe DEFAULT VALUES', [])).toThrow('NOT NULL');

    all('INSERT INTO play_probe(payload) VALUES (1)', []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(['payload: number;', 'derived: GeneratedAlways<number>;'], [ctx.computed]),
  );
});

test.each(["CHECK(label='{}' OR payload>0)", "CHECK(play_probe.'label'='{}' OR payload>0)"])(
  'it requires payload when only some labels allow its default under %s',
  async (check) => {
    const ctx = setupTest();

    const rows = await ctx.readProbe((all) => {
      all(
        `CREATE TABLE play_probe(label TEXT NOT NULL, payload INT NOT NULL DEFAULT 0, ${check}) STRICT`,
        [],
      );

      all("INSERT INTO play_probe(label) VALUES ('{}')", []);

      expect(() => all("INSERT INTO play_probe(label) VALUES ('other')", [])).toThrow('CHECK');

      all("INSERT INTO play_probe(label,payload) VALUES ('other',1)", []);
    });

    expect(rows).toStrictEqual(ctx.buildRows(['label: string;', 'payload: number;']));
  },
);

test('it requires payload when a check reads it through a generated column', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      "CREATE TABLE play_probe(label TEXT NOT NULL, payload INT NOT NULL DEFAULT 0, derived INT AS (payload) STORED, CHECK(label='{}' OR derived>0)) STRICT",
      [],
    );

    expect(() => all("INSERT INTO play_probe(label) VALUES ('other')", [])).toThrow('CHECK');

    all("INSERT INTO play_probe(label,payload) VALUES ('other',1)", []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(
      ['label: string;', 'payload: number;', 'derived: GeneratedAlways<number | null>;'],
      [ctx.computed],
    ),
  );
});

test('it requires payload when a check depends on the rowid', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      'CREATE TABLE play_probe(id INTEGER PRIMARY KEY, payload INT NOT NULL DEFAULT 0, CHECK(rowid=1 OR payload>0)) STRICT',
      [],
    );

    expect(() => all('INSERT INTO play_probe(id) VALUES (2)', [])).toThrow('CHECK');

    all('INSERT INTO play_probe(id,payload) VALUES (2,1)', []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(['id: Generated<number>;', 'payload: number;'], [ctx.generated]),
  );
});

test.each([
  "label TEXT NOT NULL, payload INT NOT NULL DEFAULT 0, n INT NOT NULL DEFAULT 1 CHECK(n>0), CHECK(label='{}' OR payload>0)",
  "label TEXT NOT NULL DEFAULT 'other', payload INT NOT NULL DEFAULT 1, n INT NOT NULL DEFAULT 1 CHECK(n>0), CHECK(label='other' AND payload>0)",
])('it keeps an independent default optional beside %s', async (columns) => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(`CREATE TABLE play_probe(${columns}) STRICT`, []);
    all("INSERT INTO play_probe(label,payload) VALUES ('other',1)", []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(['label: string;', 'payload: number;', 'n: Generated<number>;'], [ctx.generated]),
  );
});

test('it distinguishes a function call from a column of the same name', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      'CREATE TABLE play_probe(abs INT NOT NULL, payload INT NOT NULL DEFAULT 1 CHECK(abs(payload)>0)) STRICT',
      [],
    );

    all('INSERT INTO play_probe(abs) VALUES (5)', []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(['abs: number;', 'payload: Generated<number>;'], [ctx.generated]),
  );
});

test('it keeps a default optional when a nullable ANY expression reads two columns', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      'CREATE TABLE play_probe(label TEXT NOT NULL, payload INT NOT NULL DEFAULT 1, derived ANY AS (COALESCE(payload,label))) STRICT',
      [],
    );

    all("INSERT INTO play_probe(label) VALUES ('other')", []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(
      [
        'label: string;',
        'payload: Generated<number>;',
        'derived: GeneratedAlways<number | string | Uint8Array | null>;',
      ],
      [ctx.generated, ctx.computed],
    ),
  );
});

test('it allows a default that satisfies a required generated column', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      'CREATE TABLE play_probe(payload INT NOT NULL DEFAULT 1, derived INT GENERATED ALWAYS AS (NULLIF(payload,0)) STORED NOT NULL) STRICT',
      [],
    );

    all('INSERT INTO play_probe DEFAULT VALUES', []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(
      ['payload: Generated<number>;', 'derived: GeneratedAlways<number>;'],
      [ctx.generated, ctx.computed],
    ),
  );
});

test('it keeps distinct non-ASCII generated names separate in checks', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      'CREATE TABLE play_probe(label INT NOT NULL, payload INT NOT NULL DEFAULT 0, "Ä" INT AS (payload), "ä" INT AS (label), CHECK(label=1 OR "Ä">0)) STRICT',
      [],
    );

    expect(() => all('INSERT INTO play_probe(label) VALUES (2)', [])).toThrow('CHECK');

    all('INSERT INTO play_probe(label,payload) VALUES (2,1)', []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(
      [
        'label: number;',
        'payload: number;',
        'Ä: GeneratedAlways<number | null>;',
        'ä: GeneratedAlways<number | null>;',
      ],
      [ctx.computed],
    ),
  );
});

test('it keeps an independent default when a check reads a generated copy of another input', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      "CREATE TABLE play_probe(label TEXT NOT NULL, n INT NOT NULL DEFAULT 1 CHECK(n>0), derived ANY AS (label), CHECK(label='other' AND derived='other')) STRICT",
      [],
    );

    all("INSERT INTO play_probe(label) VALUES ('other')", []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(
      [
        'label: string;',
        'n: Generated<number>;',
        'derived: GeneratedAlways<number | string | Uint8Array | null>;',
      ],
      [ctx.generated, ctx.computed],
    ),
  );
});

test('it requires payload when evaluating a nullable generated column can fail', async () => {
  const ctx = setupTest();

  const rows = await ctx.readProbe((all) => {
    all(
      'CREATE TABLE play_probe(label TEXT NOT NULL, payload INT NOT NULL DEFAULT 0, derived ANY AS (CASE WHEN payload=0 THEN json(label) ELSE NULL END)) STRICT',
      [],
    );

    expect(() => all("INSERT INTO play_probe(label) VALUES ('other')", [])).toThrow(
      'malformed JSON',
    );

    all("INSERT INTO play_probe(label,payload) VALUES ('other',1)", []);
  });

  expect(rows).toStrictEqual(
    ctx.buildRows(
      [
        'label: string;',
        'payload: number;',
        'derived: GeneratedAlways<number | string | Uint8Array | null>;',
      ],
      [ctx.computed],
    ),
  );
});
