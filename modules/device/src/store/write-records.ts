import type { Draft, LinksWrite } from '../types';

export function writeRecords(draft: Draft, avatarID: string, puts: LinksWrite['puts']) {
  const records = new Map<string, LinksWrite['puts'][number]['value']>();

  for (const put of puts) {
    const key = put.key;

    if (
      key !== null &&
      typeof key === 'object' &&
      'kind' in key &&
      key['kind'] === 'node' &&
      'id' in key &&
      typeof key['id'] === 'string'
    ) {
      records.set(key['id'], put.value);
    }
  }

  for (const [id, value] of records) {
    if (value === null) {
      draft.removes.push({ table: 'record', ids: [[avatarID, id]] });
    } else {
      draft.puts.push({ table: 'record', id: [avatarID, id], value });
    }
  }
}
