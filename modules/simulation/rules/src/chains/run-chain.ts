import type { Json } from '@vers/canonical-json';
import { hashStated } from '@vers/chain';
import type { Stated } from '@vers/chain';
import { isJson } from '../is-json';
import type { ApplyInput, ChainResult, Rules, SharedChain } from '../types';

export function runChain(rules: Rules, input: SharedChain) {
  let core = rules.readCore(input.from.core);
  let last = input.from;

  const records = new Map<string, Json>();

  const writeRecords = (puts: Stated['puts']) => {
    for (const put of puts) {
      const key = put.key;
      const value = put.value;

      if (
        key === null ||
        typeof key !== 'object' ||
        !('id' in key) ||
        typeof key['id'] !== 'string' ||
        !('kind' in key) ||
        key['kind'] !== 'node'
      ) {
        throw new Error('Invalid node key');
      }

      if (value === null) {
        records.delete(key['id']);
      } else {
        records.set(key['id'], rules.readRecord({ kind: 'node', id: key['id'] }, value));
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
    records: { read: (key) => records.get(key.id) },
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
      puts: Array.from(records, ([id, value]) => ({ key: { kind: 'node', id }, value })),
    };

    return { result: hashStated(stated) };
  });

  return { result, last };
}
