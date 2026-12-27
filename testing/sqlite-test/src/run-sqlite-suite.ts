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
