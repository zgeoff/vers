import {
  ReplacedError,
  StorageError,
  checkValues,
  createQueries,
  fileShapes,
  openFile,
} from '@vers/sqlite';
import type { Engine, FileShape } from '@vers/sqlite';

export function runSQLiteSuite(open: () => Engine) {
  const engine = open();
  const shape = fileShapes.game;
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
    check(openFile(shared, fileShapes.features).kind === 'wrong-file', 'wrong file');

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
