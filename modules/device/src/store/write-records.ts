import type { LinksWrite, Row } from '../types';

export function writeRecords(row: Row, puts: LinksWrite['puts']) {
  for (const put of puts) {
    const key = put.key;
    const value = put.value;

    if (
      key !== null &&
      typeof key === 'object' &&
      'kind' in key &&
      key['kind'] === 'node' &&
      'id' in key &&
      typeof key['id'] === 'string'
    ) {
      if (value === null) {
        row.records.delete(key['id']);
      } else {
        row.records.set(key['id'], value);
      }
    }
  }
}
