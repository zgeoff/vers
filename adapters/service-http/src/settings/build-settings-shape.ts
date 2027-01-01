import { pick } from '@zgeoff/std';
import { match } from 'ts-pattern';
import { z } from 'zod';
import type { Settings } from '../types';
import { accountsShape } from './accounts-shape';
import { commonShape } from './common-shape';
import { optionalShape } from './optional-shape';
import { urlFields } from './url-fields';

const url = z.url({ protocol: /^https?$/u, error: 'is not a URL' });
const signingKey = z.string({ error: 'missing' }).min(1, { error: 'missing' });

const lootRoot = z.string({ error: 'expected 32 bytes' }).regex(/^[0-9a-f]{64}$/iu, {
  error: 'expected 32 bytes',
});

// Every variable that a service reads at its start. The release checks an app's settings against it.
export function buildSettingsShape(service: Settings['service']): z.ZodRawShape {
  const ownShape = match(service)
    .returnType<z.ZodRawShape>()
    .with('accounts', () => ({ ...pick(optionalShape, ['FILE']), ...accountsShape }))
    .with('features', () => ({ ...pick(optionalShape, ['FILE']), SIGNING_KEY: signingKey }))
    .with('game', () => ({
      ...pick(optionalShape, ['FILE', 'FIGHTS_AT_ONCE']),
      SIGNING_KEY: signingKey,
    }))
    .with('keys', () => ({ LOOT_ROOT: lootRoot }))
    .with('replay', () => pick(optionalShape, ['THREADS']))
    .exhaustive();

  return {
    ...Object.fromEntries(urlFields[service].map((field) => [field, url])),
    ...commonShape,
    ...ownShape,
  };
}
