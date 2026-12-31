import { z } from 'zod/mini';
import { SLOTS } from '../constants';
import { parseBuildRecord } from '../parse-build-record';
import type { Entries } from '../types';
import { buildSchemas } from './build-schemas';

export function buildWear(): Entries['wear'] {
  const key = { kind: 'build', id: 'build' } as const;

  const body = z.strictObject({
    slot: z.enum(SLOTS),
    itemID: z.nullable(buildSchemas().ItemIDSchema),
  });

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

      if (itemID !== null) {
        const fact = context.facts.read({ kind: 'wear', id: itemID });

        if (fact?.kind !== 'wear') {
          return { kind: 'refused', reason: 'not-revealed' };
        }

        const fits = context.content.gear.slots.some(
          (rule) => rule.class === fact.class && rule.slot === slot,
        );

        if (!fits) {
          return { kind: 'refused', reason: 'malformed' };
        }
      }

      const record = parseBuildRecord(context.records.read(key));

      // content can move a class to another slot, and one item never fills two
      const keep = (worn: string | null) => (worn === itemID ? null : worn);
      const others = { weapon: keep(record.weapon), 'body-armour': keep(record['body-armour']) };

      return {
        kind: 'applied',
        core,
        puts: [{ key, value: { ...record, ...others, [slot]: itemID } }],
        playedMs: 0,
        pay: null,
      };
    },
  };
}
