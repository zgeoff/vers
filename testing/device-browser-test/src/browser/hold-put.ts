import { interceptPut } from './intercept-put';

interface HeldPut {
  readonly accounts: ReadonlyArray<unknown>;
  readonly connection: IDBDatabase;
}

// Answers with the account rows as the open transaction sees them. The transaction then stays open,
// because each request it finishes asks for another, until something outside ends it.
export function holdPut(index: number): Promise<HeldPut> {
  const held = Promise.withResolvers<HeldPut>();

  interceptPut(index, (store, row) => {
    const tx = store.transaction;
    const ended = Promise.withResolvers<null>();

    const keepOpen = () => {
      store.count().addEventListener('success', keepOpen);
    };

    tx.addEventListener('abort', () => {
      ended.reject(tx.error ?? new Error('The transaction was aborted'));
    });

    store.put(row).addEventListener('success', () => {
      const accounts: IDBRequest<Array<unknown>> = tx.objectStore('account').getAll();

      accounts.addEventListener('success', () => {
        held.resolve({ accounts: accounts.result, connection: tx.db });
      });

      keepOpen();
    });

    return ended.promise;
  });

  return held.promise;
}
