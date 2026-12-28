import { z } from 'zod';
import type { Settings } from './types';

const keyList = z.array(z.string().min(1));

const publicKeys = z.object({
  players: keyList,
  yeses: keyList,
  services: z.object({
    accounts: keyList,
    features: keyList,
    game: keyList,
    operator: keyList,
    publisher: keyList,
    release: keyList,
  }),
});

const required = {
  game: ['REPLAY_URL', 'KEYS_URL'],
  accounts: ['GAME_URL'],
  features: ['GAME_URL'],
  keys: [],
  replay: [],
};

export function readSettings(
  service: Settings['service'],
  environment: Record<string, string | undefined>,
) {
  const urls: Record<string, string> = {};
  const fields = [...required[service]];

  if (service === 'game' && environment['ACCOUNTS_URL'] !== undefined) {
    fields.push('ACCOUNTS_URL');
  }

  for (const field of fields) {
    const parsed = z.url({ protocol: /^https?$/u }).safeParse(environment[field]);

    if (!parsed.success) {
      return { kind: 'refused', field, message: 'is not a URL' } as const;
    }

    urls[field] = parsed.data;
  }

  const schema = z.object({
    PORT: z.coerce.number().int().min(1).max(65_535),
    GIT_SHA: z.string().min(1).default('local'),
    FILE: z.string().min(1).default(`${service}.db`),
    FIGHTS_AT_ONCE: z.coerce.number().int().positive().default(1),
    THREADS: z.coerce.number().int().positive().default(1),
    PUBLIC_KEYS: z
      .string()
      .transform((text, ctx) => {
        try {
          const value: unknown = JSON.parse(text);

          return value;
        } catch {
          ctx.addIssue({ code: 'custom', message: 'invalid public keys' });

          return z.NEVER;
        }
      })
      .pipe(publicKeys),
  });

  const parsed = schema.safeParse(environment);

  if (!parsed.success) {
    const [first] = parsed.error.issues;

    return {
      kind: 'refused',
      field: String(first?.path[0]),
      message: first?.message ?? 'invalid setting',
    } as const;
  }

  const data = parsed.data;
  const key = service === 'keys' ? (environment['LOOT_ROOT'] ?? '') : '';

  if (service === 'keys' && !/^[0-9a-f]{64}$/iu.test(key)) {
    return { kind: 'refused', field: 'LOOT_ROOT', message: 'expected 32 bytes' } as const;
  }

  const signs = service !== 'keys' && service !== 'replay';
  const signingKey = signs ? environment['SIGNING_KEY'] : undefined;

  if (signs && (signingKey === undefined || signingKey.length === 0)) {
    return { kind: 'refused', field: 'SIGNING_KEY', message: 'missing' } as const;
  }

  return {
    kind: 'settings',
    settings: {
      service,
      port: data.PORT,
      file: data.FILE,
      release: data.GIT_SHA,
      publicKeys: data.PUBLIC_KEYS,
      threads: data.THREADS,
      fightsAtOnce: data.FIGHTS_AT_ONCE,
      root: Uint8Array.from(Buffer.from(key, 'hex')),
      urls,
      ...(signingKey === undefined ? {} : { signingKey }),
    } satisfies Settings,
  } as const;
}
