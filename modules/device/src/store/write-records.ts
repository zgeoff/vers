import { parseRecordKey } from '@vers/rules/contract';
import type { Draft, LinksWrite } from '../types';
import { formatRowKey } from './format-row-key';

export function writeRecords(draft: Draft, avatarID: string, puts: LinksWrite['puts']) {
  const records = new Map<string, LinksWrite['puts'][number]['value']>();

  for (const put of puts) {
    const key = parseRecordKey(put.key);

    if (key) {
      records.set(formatRowKey(key), put.value);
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
