import { stringifyCanonical } from '@vers/canonical-json';
import { sortUnique } from './sort-unique';
import type { Stated } from './types';

export function buildStated(stated: Stated) {
  return {
    core: stated.core,
    pay: stated.pay,
    puts: sortUnique(stated.puts, (put) => stringifyCanonical(put.key)).map((put) => ({
      key: put.key,
      value: put.value,
    })),
  };
}
