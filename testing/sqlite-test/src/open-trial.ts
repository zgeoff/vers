import { createQueries, openFile } from '@vers/sqlite';
import type { Engine, FileShape } from '@vers/sqlite';

const shape: FileShape = {
  name: 'game.db',
  applicationID: 0x74726961,
  migrations: [
    {
      number: 1,
      name: 'probe',
      up: (all) => {
        all(
          'CREATE TABLE probe(id TEXT NOT NULL, sequence INTEGER, part INTEGER, PRIMARY KEY(sequence, part)) STRICT',
          [],
        );
      },
    },
  ],
  onRestore: null,
};

const count = 100;

export function openTrial(engine: Engine, id: string) {
  const opened = openFile(engine, shape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  const file = opened.file;
  const queries = createQueries<{ probe: { id: string; sequence: number; part: number } }>();
  const read = queries.selectFrom('probe').selectAll().orderBy('sequence').orderBy('part');

  const verify = () => {
    const rows = file.read(read);

    if (
      engine.all('PRAGMA quick_check', [])[0]?.['quick_check'] !== 'ok' ||
      rows.length !== 2 * count ||
      rows.some(
        (row, index) =>
          row.id !== id ||
          row.sequence !== Math.floor(index / 2) + 1 ||
          row.part !== (index % 2) + 1,
      )
    ) {
      throw new Error(`Failed recovery for ${id}, found ${rows.length} rows`);
    }

    return { id, recovered: count };
  };

  const write = () => {
    if (
      engine.all('PRAGMA synchronous', [])[0]?.['synchronous'] !== 2 ||
      engine.all('PRAGMA journal_mode', [])[0]?.['journal_mode'] !== 'wal'
    ) {
      throw new Error('Expected WAL and synchronous FULL');
    }

    const durationMs = [];

    for (let sequence = 1; sequence <= count; sequence++) {
      const first = queries.insertInto('probe').values({ id, sequence, part: 1 });
      const second = queries.insertInto('probe').values({ id, sequence, part: 2 });
      const startMs = performance.now();

      file.run((tx) => {
        tx.all(first);
        tx.all(second);
      });

      durationMs.push(performance.now() - startMs);
    }

    return { id, answered: count, durationMs };
  };

  const arm = (publish: (receipt: ReturnType<typeof write> & { inFlight: number }) => void) => {
    const receipt = write();
    const sequence = count + 1;
    const first = queries.insertInto('probe').values({ id, sequence, part: 1 });
    const second = queries.insertInto('probe').values({ id, sequence, part: 2 });

    file.run((tx) => {
      tx.all(first);

      publish({ ...receipt, inFlight: sequence });

      // Only the test process or worker is killed. The transaction stays open until then.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
      tx.all(second);
    });

    throw new Error('Writer resumed before the kill');
  };

  return { arm, write, verify };
}
