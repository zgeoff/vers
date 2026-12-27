import { ignoreRejection, toRows } from '@zgeoff/std';
import type { Compilable } from 'kysely';
import invariant from 'tiny-invariant';
import { checkValues } from './check-values';
import { ReplacedError } from './replaced-error';
import type { Engine, FileShape, OpenedFile, SQLiteFile, Tx } from './types';

export function openFile(engine: Engine, shape: FileShape): OpenedFile {
  const all = engine.all;

  try {
    for (const [index, migration] of shape.migrations.entries()) {
      invariant(migration.number === index + 1, 'Expected consecutive SQLite migrations');
    }

    const result = withTransaction(engine, () => claimFile(engine, shape));

    if (result.kind !== 'claimed') {
      engine.close();

      return result;
    }

    for (const migration of shape.migrations.slice(result.version)) {
      withTransaction(engine, () => {
        checkProcess(engine, result.number);

        // TypeScript allows a promise-returning function where the callback returns void.
        const up: (query: Engine['all']) => unknown = migration.up;
        const answer = up(all);

        checkSynchronous(answer);
        invariant(all('PRAGMA foreign_key_check', []).length === 0);
        all(`PRAGMA user_version=${migration.number}`, []);
      });
    }

    all('PRAGMA foreign_keys=ON', []);

    return { kind: 'opened', file: createFile(engine, result.number) };
  } catch (error) {
    engine.close();
    throw error;
  }
}

function withTransaction<Value>(engine: Engine, work: () => Value): Value {
  engine.all('BEGIN IMMEDIATE', []);

  try {
    const answer = work();

    checkSynchronous(answer);

    engine.all('COMMIT', []);

    return answer;
  } catch (error) {
    try {
      engine.all('ROLLBACK', []);
    } catch {
      // SQLite can roll back a full disk error itself.
    }

    throw error;
  }
}

function checkSynchronous(answer: unknown) {
  if (
    answer !== null &&
    (typeof answer === 'object' || typeof answer === 'function') &&
    'then' in answer &&
    typeof answer.then === 'function'
  ) {
    if (answer instanceof Promise) {
      ignoreRejection(
        answer,
        'The caller receives the synchronous refusal and the transaction rolls back',
      );
    }

    throw new TypeError('A SQLite transaction must finish synchronously');
  }
}

function claimFile(engine: Engine, shape: FileShape) {
  const all = engine.all;
  const id = all('PRAGMA application_id', [])[0]?.['application_id'];
  const version = all('PRAGMA user_version', [])[0]?.['user_version'];

  invariant(typeof version === 'number');

  if (version < 0 || (id === 0 && version !== 0) || (id !== 0 && id !== shape.applicationID)) {
    return { kind: 'wrong-file' } as const;
  }

  if (version > shape.migrations.length) {
    return { kind: 'newer', version, newest: shape.migrations.length } as const;
  }

  const tables = all(
    "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*'",
    [],
  );

  if (
    (id === 0 && tables.length > 0) ||
    (id !== 0 && !tables.some((row) => row['name'] === 'process')) ||
    (version === 0 && tables.some((row) => row['name'] !== 'process'))
  ) {
    return { kind: 'wrong-file' } as const;
  }

  if (id === 0) {
    all(`PRAGMA application_id=${shape.applicationID}`, []);
    all('CREATE TABLE process(number INTEGER NOT NULL) STRICT', []);
    all('INSERT INTO process VALUES (0)', []);
  }

  const rows = all('UPDATE process SET number=number+1 RETURNING number', []);
  const number = rows[0]?.['number'];

  invariant(rows.length === 1 && typeof number === 'number' && Number.isSafeInteger(number));

  return { kind: 'claimed', number, version } as const;
}

function checkProcess(engine: Engine, number: number) {
  if (engine.all('SELECT number FROM process', [])[0]?.['number'] !== number) {
    throw new ReplacedError();
  }
}

function createFile(engine: Engine, processNumber: number): SQLiteFile {
  let running = false;

  const readRows = <Row>(query: Compilable<Row>, selectOnly: boolean) => {
    const compiled = query.compile();

    if ((selectOnly && compiled.query.kind !== 'SelectQueryNode') || hasSeparator(compiled.sql)) {
      throw new TypeError('Expected one select');
    }

    checkValues(compiled.parameters);

    return toRows<Row>(engine.all(compiled.sql, compiled.parameters));
  };

  return {
    processNumber,
    close: engine.close,
    read: (query) => readRows(query, true),
    run: (work) => {
      invariant(!running, 'Nested transaction');

      running = true;

      try {
        return withTransaction(engine, () => {
          checkProcess(engine, processNumber);

          let active = true;

          const tx: Tx = {
            all: (query) => {
              invariant(active, 'Expired transaction');

              return readRows(query, false);
            },
          };

          try {
            return work(tx);
          } finally {
            active = false;
          }
        });
      } finally {
        running = false;
      }
    },
  };
}

// SQLite permits doubled quotes inside a quoted string or identifier.
function hasSeparator(sql: string) {
  const tokens =
    /'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|;/gu;

  for (const token of sql.matchAll(tokens)) {
    if (token[0] === ';') {
      return true;
    }
  }

  return false;
}
