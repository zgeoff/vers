import { z } from 'zod/mini';
import { parseBuildRecord } from '../parse-build-record';
import type { Entries } from '../types';
import { buildSchemas } from './build-schemas';

export function buildChooseSkill(): Entries['choose-skill'] {
  const key = { kind: 'build', id: 'build' } as const;
  const body = z.strictObject({ skillID: buildSchemas().IDSchema });

  const parseBody: Entries['choose-skill']['parseBody'] = (value) =>
    body.safeParse(value, { jitless: true }).data;

  return {
    role: 'other',
    parseTap: parseBody,
    parseBody,
    collectFacts: () => [],
    collectReads: () => [key],
    completeBody: (_, __, choice) => choice,
    apply(context, core, choice) {
      const skillID = choice.skillID;

      if (core.openStage && core.openStage.version !== context.version) {
        return { kind: 'refused', reason: 'stage-version-differs' };
      }

      if (!context.content.gear.skills.some((skill) => skill.id === skillID)) {
        return { kind: 'refused', reason: 'malformed' };
      }

      const record = parseBuildRecord(context.records.read(key));

      return {
        kind: 'applied',
        core,
        puts: [{ key, value: { ...record, skillID } }],
        playedMs: 0,
        pay: null,
      };
    },
  };
}
