import { z } from 'zod';
import type { Settings } from '../types';
import { isPublicKey } from './is-public-key';

const keyList = z.array(z.string().refine(isPublicKey, 'expected Ed25519 public keys alone'));

// zod's own message quotes an unknown name, which can be a key that landed in the wrong place
const wrongNames = 'expected the lists that the service knows, and no other name';

const publicKeys = z.strictObject(
  {
    players: keyList,
    yeses: keyList,
    services: z.strictObject(
      { features: keyList, game: keyList, operator: keyList, web: keyList, release: keyList },
      wrongNames,
    ),
  },
  wrongNames,
);

const required = {
  game: ['REPLAY_URL', 'KEYS_URL', 'ACCOUNTS_URL'],
  accounts: [],
  features: ['GAME_URL'],
  keys: [],
  replay: [],
};

export function readSettings(
  service: Settings['service'],
  environment: Record<string, string | undefined>,
) {
  const urls: Record<string, string> = {};

  for (const field of required[service]) {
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

  const signs = service === 'features' || service === 'game';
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
