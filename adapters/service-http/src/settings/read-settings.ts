import { pick } from '@zgeoff/std';
import { z } from 'zod';
import type { Settings } from '../types';
import { accountsShape } from './accounts-shape';
import { buildSettingsShape } from './build-settings-shape';
import { commonShape } from './common-shape';
import { isOwnKey } from './is-own-key';
import { optionalShape } from './optional-shape';
import { urlFields } from './url-fields';

export function readSettings(
  service: Settings['service'],
  environment: Record<string, string | undefined>,
) {
  const checked = z.object(buildSettingsShape(service)).safeParse(environment);

  if (!checked.success) {
    const [first] = checked.error.issues;

    return {
      kind: 'refused',
      field: String(first?.path[0]),
      message: first?.message ?? 'invalid setting',
    } as const;
  }

  const data = z.object(commonShape).parse(environment);
  const optional = z.object(optionalShape).parse(checked.data);
  const urls = z.record(z.string(), z.string()).parse(pick(environment, urlFields[service]));
  const signingKey = 'SIGNING_KEY' in checked.data ? environment['SIGNING_KEY'] : undefined;
  const root = 'LOOT_ROOT' in checked.data ? environment['LOOT_ROOT'] : undefined;
  const ownKeys = data.PUBLIC_KEYS.services[service === 'game' ? 'game' : 'features'];

  // with any other key the service starts, and then every call that it makes is refused
  if (signingKey !== undefined && !isOwnKey(signingKey, ownKeys)) {
    return {
      kind: 'refused',
      field: 'SIGNING_KEY',
      message: "is no key that PUBLIC_KEYS lists as this service's",
    } as const;
  }

  return {
    kind: 'settings',
    settings: {
      service,
      port: data.PORT,
      file: optional.FILE ?? `${service}.db`,
      release: data.GIT_SHA,
      publicKeys: data.PUBLIC_KEYS,
      threads: optional.THREADS,
      fightsAtOnce: optional.FIGHTS_AT_ONCE,
      root: Uint8Array.from(Buffer.from(root ?? '', 'hex')),
      urls,
      ...(signingKey !== undefined && { signingKey }),
      ...(service === 'accounts' && { accounts: z.object(accountsShape).parse(environment) }),
    } satisfies Settings,
  } as const;
}
