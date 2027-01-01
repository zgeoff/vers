import { z } from 'zod/mini';
import { parseBuildRecord } from '../parse-build-record';
import type { Entries } from '../types';
import { buildSchemas } from './build-schemas';

export function buildWear(): Entries['wear'] {
  const key = { kind: 'build', id: 'build' } as const;
  const schema = buildSchemas();
  const body = z.strictObject({ slot: schema.SlotSchema, itemID: z.nullable(schema.ItemIDSchema) });

  const parseBody: Entries['wear']['parseBody'] = (value) =>
    body.safeParse(value, { jitless: true }).data;

  return {
    role: 'other',
    parseTap: parseBody,
    parseBody,
    collectFacts: (_, choice) =>
      choice.itemID === null ? [] : [{ kind: 'wear', id: choice.itemID }],
    collectReads: () => [key],
    completeBody: (_, __, choice) => choice,
    apply(context, core, choice) {
      const slot = choice.slot;
      const itemID = choice.itemID;

      if (core.openStage && core.openStage.version !== context.version) {
        return { kind: 'refused', reason: 'stage-version-differs' };
      }

      const slots = context.content.gear.slots;
      const rule = slots.find((candidate) => candidate.id === slot);
      const record = parseBuildRecord(context.records.read(key));
      const worn = Object.entries(record.worn);

      // the content may have taken a slot away while an item was in it, and the item still comes off
      if (!rule && (itemID !== null || !worn.some(([filled]) => filled === slot))) {
        return { kind: 'refused', reason: 'malformed' };
      }

      if (itemID !== null) {
        const fact = context.facts.read({ kind: 'wear', id: itemID });

        if (fact?.kind !== 'wear') {
          return { kind: 'refused', reason: 'not-revealed' };
        }

        if (rule?.takes.includes(fact.class) !== true) {
          return { kind: 'refused', reason: 'malformed' };
        }
      }

      // one item never fills two slots, and one in a slot that the content took away is free
      const kept = worn.filter(
        ([filled, wornID]) =>
          filled !== slot &&
          wornID !== itemID &&
          slots.some((candidate) => candidate.id === filled),
      );

      const added = itemID === null ? [] : [[slot, itemID] as const];

      return {
        kind: 'applied',
        core,
        puts: [{ key, value: { ...record, worn: Object.fromEntries([...kept, ...added]) } }],
        playedMs: 0,
        pay: null,
      };
    },
  };
}
