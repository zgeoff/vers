import type { PutFault } from '../types';
import { interceptPut } from './intercept-put';

// Both faults are the browser's own errors, so the real transaction decides what survives.
export function failPut(index: number, fault: PutFault) {
  interceptPut(index, (store, row) => {
    if (fault === 'value') {
      return store.put({ ...row, refused: () => {} });
    }

    store.put(row);

    return store.add(row);
  });
}
