import { isJson } from '@vers/canonical-json';
import type { Json } from '@vers/canonical-json';
import { hashStated } from '@vers/chain';
import type { Stated } from '@vers/chain';
import { parseRecordKey } from './avatar/parse-record-key';
import type { ApplyInput, ChainResult, RecordKey, Rules, SharedChain } from './types';

export function runChain(rules: Rules, input: SharedChain) {
  let core = rules.readCore(input.from.core);
  let last = input.from;

  // a node ID never equals the ID of the build record
  const records = new Map<string, { readonly key: RecordKey; readonly value: Json }>();

  const writeRecords = (puts: Stated['puts']) => {
    for (const put of puts) {
      const key = parseRecordKey(put.key);
      const value = put.value;

      if (!key) {
        throw new Error('Invalid record key');
      }

      if (value === null) {
        records.delete(key.id);
      } else {
        records.set(key.id, { key, value: rules.readRecord(key, value) });
      }
    }
  };

  writeRecords(last.puts);

  const context: ApplyInput = {
    avatarID: input.avatarID,
    version: input.version,
    mapSeed: input.mapSeed,
    content: input.content,
    stage: null,
    records: { read: (key) => records.get(key.id)?.value },
    facts: {
      read: (key) => input.facts.find((fact) => fact.id === key.id && fact.kind === key.kind),
    },
  };

  const result: ChainResult = input.drafts.map((draft) => {
    const completed = rules.completeDraft(context, core, draft);
    const answer = rules.applyEntry(context, core, completed);

    if (answer.kind === 'refused') {
      return { refused: answer.reason };
    }

    core = answer.core;

    const pay = answer.pay;
    const puts = answer.puts;

    if (!isJson(core) || !isJson(pay)) {
      throw new Error('Expected JSON state');
    }

    const stated = {
      core,
      pay,
      puts: puts.map((put) => ({ value: put.value, key: { ...put.key } })),
    };

    writeRecords(stated.puts);

    last = {
      core,
      pay,
      puts: Array.from(records.values(), (record) => ({
        key: { ...record.key },
        value: record.value,
      })),
    };

    return { result: hashStated(stated) };
  });

  return { result, last };
}
