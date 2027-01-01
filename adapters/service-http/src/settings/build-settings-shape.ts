import { pick } from '@zgeoff/std';
import { z } from 'zod';
import type { Settings } from '../types';
import { accountsShape } from './accounts-shape';
import { commonShape } from './common-shape';
import { urlFields } from './url-fields';
import { workShape } from './work-shape';

const url = z.url({ protocol: /^https?$/u, error: 'is not a URL' });
const signingKey = z.string({ error: 'missing' }).min(1, { error: 'missing' });

const lootRoot = z.string({ error: 'expected 32 bytes' }).regex(/^[0-9a-f]{64}$/iu, {
  error: 'expected 32 bytes',
});

// Every variable that a service reads at its start. The release checks an app's settings against it.
export function buildSettingsShape(service: Settings['service']): z.ZodRawShape {
  const signs = service === 'features' || service === 'game';

  return {
    ...Object.fromEntries(urlFields[service].map((field) => [field, url])),
    ...commonShape,
    ...(service === 'accounts' && accountsShape),
    ...(service === 'game' && pick(workShape, ['FIGHTS_AT_ONCE'])),
    ...(service === 'replay' && pick(workShape, ['THREADS'])),
    ...(service === 'keys' && { LOOT_ROOT: lootRoot }),
    ...(signs && { SIGNING_KEY: signingKey }),
  };
}
