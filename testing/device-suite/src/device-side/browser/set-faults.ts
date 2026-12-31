import { createBackgroundWork } from '@zgeoff/std';
import type { Control } from '../../types';

// Each put goes through here, so a save can fail as it does on a full disk, or stay open at one row
// until the test ends the worker.
export function setFaults(readControl: () => Control): void {
  const prototype = IDBObjectStore.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, 'put');
  const put: unknown = original?.value;

  if (!original || typeof put !== 'function') {
    throw new Error('This browser has no IDBObjectStore.put');
  }

  let writes = 0;
  let armed: Control['dieAt'] = null;

  Object.defineProperty(prototype, 'put', {
    ...original,
    value(this: IDBObjectStore, ...args: ReadonlyArray<unknown>) {
      const control = readControl();
      const isPlay = this.keyPath === 'id';

      if (isPlay && control.isDiskFull) {
        throw new DOMException('The disk is full', 'QuotaExceededError');
      }

      const request: unknown = Reflect.apply(put, this, args);

      if (armed !== control.dieAt) {
        armed = control.dieAt;
        writes = 0;
      }

      if (isPlay && armed && armed.table === this.name) {
        writes += 1;

        if (writes === armed.after + 1) {
          return holdOpen(this);
        }
      }

      return request;
    },
  });
}

const background = createBackgroundWork({ onError: console.error });

// The transaction stays open because each request that ends asks for another.
function holdOpen(store: IDBObjectStore) {
  const keepOpen = () => {
    store.count().addEventListener('success', keepOpen);
  };

  store.count().addEventListener('success', () => {
    background.run('tell the test', () => fetch('/held', { method: 'POST' }));

    keepOpen();
  });

  return new Promise(() => {});
}
