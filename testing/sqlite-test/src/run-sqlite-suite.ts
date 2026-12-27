import { featuresShape } from '@vers/features-tables';
import { gameShape } from '@vers/game-tables';
import { ReplacedError, StorageError, checkValues, createQueries, openFile } from '@vers/sqlite';
import type { Engine, FileShape } from '@vers/sqlite';

export function runSQLiteSuite(open: () => Engine) {
  const engine = open();
  const shape = { ...gameShape, migrations: [] };
  let full = false;

  const shared: Engine = {
    all: (sql, values) => {
      if (full && sql === 'COMMIT') {
        throw new StorageError('Full disk');
      }

      return engine.all(sql, values);
    },
    close: () => {},
  };

  try {
    check(engine.all('SELECT 1 AS [a;b]', [])[0]?.['a;b'] === 1, 'bracketed identifier');
    checkThrows(() => engine.all('SELECT 1\0; SELECT 2', []), TypeError);
    checkThrows(() => engine.all("SELECT $name('); SELECT 'x'", [1]), TypeError);
    check(engine.all('; SELECT 1 AS n;;\uFEFF', [])[0]?.['n'] === 1, 'empty delimiters');
    check(engine.all('SELECT $x(a) AS n', [4])[0]?.['n'] === 4, 'parameter suffix');

    checkThrows(
      () =>
        engine.all(
          'CREATE TABLE play_probe(id INTEGER PRIMARY KEY) STRICT; INSERT INTO play_probe VALUES (42)',
          [],
        ),
      TypeError,
    );

    check(
      engine.all("SELECT name FROM sqlite_schema WHERE name='play_probe'", []).length === 0,
      'no partial create',
    );

    checkThrows(() => engine.all(' -- ;\n /* ; */ ', []), TypeError);

    engine.all('PRAGMA user_version=1', []);

    check(openFile(shared, shape).kind === 'wrong-file', 'unmarked future version');

    engine.all('PRAGMA user_version=0', []);

    const first = openFile(shared, shape);

    check(first.kind === 'opened', 'initial open');

    const file = first.file;
    const queries = createQueries<{ process: { number: number } }>();
    const read = queries.selectFrom('process').selectAll();
    const write = queries.updateTable('process').set({ number: 9 });

    check(file.processNumber === 1, 'first process');
    check(engine.all('PRAGMA foreign_keys', [])[0]?.['foreign_keys'] === 1, 'foreign keys');
    check(engine.all('PRAGMA synchronous', [])[0]?.['synchronous'] === 2, 'full sync');
    checkValues(['a', 1.5, null, new Uint8Array(2), Number.MAX_SAFE_INTEGER]);

    for (const value of [
      new Date(0),
      true,
      {},
      undefined,
      Number.NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      checkThrows(() => {
        checkValues([value]);
      }, TypeError);
    }

    const literal = read.compile();

    const select = (sql: string) =>
      file.read<{ number: number }>({ compile: () => ({ ...literal, sql }) });

    check(select("select length('a;b') as number")[0]?.number === 3, 'quoted semicolon');
    check(select('select 1 as number /* ;')[0]?.number === 1, 'comment until end');
    checkThrows(() => select('select 1; select 2'), TypeError);
    checkThrows(() => file.read(write), TypeError);
    checkThrows(() => file.run(() => file.run(() => 0)));

    const expired = file.run((tx) => tx);

    checkThrows(() => expired.all(read));

    checkThrows(
      () =>
        file.run<unknown>((tx) => {
          tx.all(write);

          return Promise.resolve(1);
        }),
      TypeError,
    );

    checkThrows(() =>
      file.run((tx) => {
        tx.all(write);
        throw new Error('undo');
      }),
    );

    full = true;

    checkThrows(() => file.run((tx) => tx.all(write)), StorageError);

    full = false;

    check(file.run((tx) => tx.all(read)[0]?.number) === 1, 'rollback');
    check(openFile(shared, featuresShape).kind === 'wrong-file', 'wrong file');

    engine.all('PRAGMA user_version=-1', []);

    check(openFile(shared, shape).kind === 'wrong-file', 'negative schema number');

    engine.all('PRAGMA user_version=0', []);

    const migration: FileShape = {
      ...shape,
      migrations: [
        {
          number: 1,
          name: 'test',
          up: (all) => {
            all('UPDATE process SET number=99', []);
            throw new Error('failed migration');
          },
        },
      ],
    };

    checkThrows(() => openFile(shared, migration));
    check(file.read(read)[0]?.number === 2, 'failed migration rolled back');
    checkThrows(() => file.run(() => 0), ReplacedError);

    const next = openFile(shared, {
      ...shape,
      migrations: [{ number: 1, name: 'test', up: () => {} }],
    });

    check(next.kind === 'opened' && next.file.processNumber === 3, 'migration');
    check(openFile(shared, shape).kind === 'newer', 'future version');

    engine.all('PRAGMA foreign_keys=OFF', []);

    const upgrade: FileShape = {
      ...shape,
      migrations: [
        {
          number: 1,
          name: 'committed',
          up: () => {
            throw new Error('ran twice');
          },
        },
        {
          number: 2,
          name: 'parent',
          up: (all) => {
            all('CREATE TABLE parent(id INTEGER PRIMARY KEY) STRICT', []);
            all('INSERT INTO parent VALUES (1)', []);
          },
        },
        {
          number: 3,
          name: 'child',
          up: (all) => {
            all('CREATE TABLE child(id INTEGER REFERENCES parent(id)) STRICT', []);
            all('INSERT INTO child VALUES (2)', []);
          },
        },
      ],
    };

    checkThrows(() => openFile(shared, upgrade));

    check(
      engine.all('PRAGMA user_version', [])[0]?.['user_version'] === 2,
      'kept earlier migration',
    );

    check(
      engine.all("SELECT name FROM sqlite_schema WHERE name='child'", []).length === 0,
      'rolled back DDL',
    );

    const retry = openFile(shared, {
      ...shape,
      migrations: [
        ...upgrade.migrations.slice(0, 2),
        {
          number: 3,
          name: 'child',
          up: (all) => {
            all('CREATE TABLE child(id INTEGER REFERENCES parent(id)) STRICT', []);
            all('INSERT INTO child SELECT id FROM parent', []);
          },
        },
      ],
    });

    check(retry.kind === 'opened', 'resume migration');
    check(engine.all('SELECT id FROM child', [])[0]?.['id'] === 1, 'kept earlier data');
    checkThrows(() => engine.all('INSERT INTO child VALUES (2)', []));

    engine.all('PRAGMA foreign_keys=OFF', []);

    const asynchronous = {
      number: 4,
      name: 'async',
      up: (all: Engine['all']): unknown => {
        all('INSERT INTO child VALUES (2)', []);

        return Promise.reject(new Error('late failure'));
      },
    };

    checkThrows(
      () =>
        openFile(shared, {
          ...upgrade,
          migrations: [...upgrade.migrations, asynchronous],
        }),
      TypeError,
    );

    check(
      engine.all('PRAGMA user_version', [])[0]?.['user_version'] === 3,
      'synchronous migrations',
    );

    const before = engine.all('SELECT number FROM process', [])[0]?.['number'];

    checkThrows(() =>
      openFile(shared, {
        ...upgrade,
        migrations: [...upgrade.migrations, { number: 5, name: 'gap', up: () => {} }],
      }),
    );

    check(
      engine.all('SELECT number FROM process', [])[0]?.['number'] === before,
      'validate before claiming',
    );

    const create = 'CREATE TABLE play_probe(id INTEGER PRIMARY KEY) STRICT';
    const insert = 'INSERT INTO play_probe VALUES (42)';

    const migrate = (up: FileShape['migrations'][number]['up']) =>
      openFile(shared, {
        ...shape,
        migrations: [...upgrade.migrations, { number: 4, name: 'probe', up }],
      });

    checkThrows(
      () =>
        migrate((all) => {
          all('DELETE FROM child', []);
          all(`${create}; /* ; */ -- ;\n${insert}`, []);
        }),
      TypeError,
    );

    check(engine.all('PRAGMA user_version', [])[0]?.['user_version'] === 3, 'batch version');
    check(engine.all('SELECT id FROM child', [])[0]?.['id'] === 1, 'batch rollback');

    const corrected = migrate((all) => {
      all(`${create}; -- ;`, []);
      all(`${insert}; /* ; */`, []);
    });

    check(corrected.kind === 'opened', 'retry separate statements');

    engine.all('CREATE TABLE play_archive$x(id INT) STRICT', []);

    const trigger = `CREATE TRIGGER archive AFTER INSERT ON play_probe BEGIN
      INSERT INTO play_archive$x VALUES (new.id);
      UPDATE play_archive$x SET id=id+1;
    END;`;

    checkThrows(() => engine.all(`${trigger} INSERT INTO play_probe VALUES (9)`, []), TypeError);

    engine.all(trigger, []);
    engine.all('INSERT INTO play_probe VALUES (9)', []);

    check(engine.all('SELECT id FROM play_archive$x', [])[0]?.['id'] === 10, 'trigger body');
    check(engine.all('PRAGMA user_version', [])[0]?.['user_version'] === 4, 'retry version');
    check(engine.all('SELECT id FROM play_probe WHERE id=42', [])[0]?.['id'] === 42, 'retry data');

    check(
      engine.all(`SELECT 'it''s;ok' AS "a;""b" /* ; */; -- ;`, [])[0]?.['a;"b'] === "it's;ok",
      'quoted separators',
    );

    engine.all(
      'CREATE TABLE play_defaults(payload TEXT NOT NULL DEFAULT (CAST(NULL AS TEXT)), n INT NOT NULL DEFAULT 3) STRICT',
      [],
    );

    engine.all("CREATE TABLE play_invalid(n INT NOT NULL DEFAULT 'abc') STRICT", []);

    checkThrows(() => engine.all('INSERT INTO play_invalid DEFAULT VALUES', []));
    checkThrows(() => engine.all('INSERT INTO play_defaults DEFAULT VALUES', []));

    check(
      engine.all("INSERT INTO play_defaults(payload) VALUES ('ok') RETURNING n", [])[0]?.['n'] ===
        3,
      'literal default',
    );

    return 'passed';
  } finally {
    engine.close();
  }
}

function check(result: boolean, reason: string): asserts result {
  if (!result) {
    throw new Error(reason);
  }
}

function checkThrows(work: () => unknown, kind: new (message?: string) => Error = Error) {
  try {
    work();
  } catch (error) {
    if (error instanceof kind) {
      return;
    }

    throw error;
  }

  throw new Error('Expected a refusal');
}
