import type { openBunEngine } from '@vers/sqlite-bun';

type Engine = ReturnType<typeof openBunEngine>;

export function observeTransactions(
  engine: Engine,
  interrupt: () => boolean,
  committed: () => void,
): Engine {
  let active = true;
  let dirty = false;

  const close = () => {
    active = false;
  };

  return {
    close,
    all(sql, values) {
      if (!active) {
        throw new Error('Stopped simulator writer');
      }

      if (sql === 'BEGIN IMMEDIATE' || sql === 'ROLLBACK') {
        dirty = false;
      }

      if (dirty && sql === 'COMMIT' && interrupt()) {
        close();

        engine.all('ROLLBACK', []);
        throw new Error('Interrupted simulator save');
      }

      const result = engine.all(sql, values);

      if (/^(?:insert|update|delete|replace) /iu.test(sql)) {
        dirty ||= Boolean(engine.all('SELECT changes() AS changed', [])[0]?.['changed']);
      }

      if (sql === 'COMMIT' && dirty) {
        dirty = false;

        committed();
      }

      return result;
    },
  };
}
