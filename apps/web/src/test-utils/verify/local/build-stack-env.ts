import { join } from 'node:path';
import { parseEnv } from 'node:util';
import type { StackKeys, StackPorts, StackServiceName } from './types';

export const stackServiceNames = [
  'accounts',
  'keys',
  'replay',
  'game',
  'features',
] as const satisfies ReadonlyArray<StackServiceName>;

interface StackEnvRequest {
  readonly ports: StackPorts;
  readonly keys: StackKeys;
  readonly stackEnvText: string;
}

interface ServiceEnvRequest extends StackEnvRequest {
  readonly dataDirectory: string;
}

export function buildServiceEnvs(
  request: ServiceEnvRequest,
): Record<StackServiceName, Record<string, string>> {
  const keys = request.keys;
  const ports = request.ports;

  const publicKeys = JSON.stringify({
    players: [keys.player.publicKey],
    yeses: [keys.yes.publicKey],
    services: {
      features: [keys.features.publicKey],
      game: [keys.game.publicKey],
      operator: [],
      release: [],
      web: [keys.web.publicKey],
    },
  });

  const buildCommonEnv = (service: StackServiceName) => ({
    NODE_ENV: 'development',
    PORT: String(ports.services[service]),
    PUBLIC_KEYS: publicKeys,
  });

  return {
    accounts: {
      ...buildCommonEnv('accounts'),
      ...pickStackEnv(request.stackEnvText, ['JWT_SIGNING_PRIVKEY', 'SERVICE_AUTH_JWKS']),
      API_IDENTIFIER: buildURL(ports.web),
      EMAIL_FROM: 'noreply@vers.test',
      FILE: buildServiceFile(request.dataDirectory, 'accounts'),
      HOSTNAME: '127.0.0.1',
      LOG_LEVEL: 'warn',
      PLAYER_TOKEN_SIGNING_KEY: keys.player.privateKey,
      RESEND_API_KEY: 'stub-key',
      RESEND_BASE_URL: buildURL(ports.resend),
      YES_SIGNING_KEY: keys.yes.privateKey,
    },
    keys: { ...buildCommonEnv('keys'), LOOT_ROOT: keys.lootRoot },
    replay: { ...buildCommonEnv('replay'), THREADS: '1' },
    game: {
      ...buildCommonEnv('game'),
      ACCOUNTS_URL: buildURL(ports.services.accounts),
      FIGHTS_AT_ONCE: '1',
      FILE: buildServiceFile(request.dataDirectory, 'game'),
      KEYS_URL: buildURL(ports.services.keys),
      REPLAY_URL: buildURL(ports.services.replay),
      SIGNING_KEY: keys.game.privateKey,
    },
    features: {
      ...buildCommonEnv('features'),
      FILE: buildServiceFile(request.dataDirectory, 'features'),
      GAME_URL: buildURL(ports.services.game),
      SIGNING_KEY: keys.features.privateKey,
    },
  };
}

export function buildWebEnv(request: StackEnvRequest): Record<string, string> {
  const ports = request.ports;

  return {
    ...pickStackEnv(request.stackEnvText, ['SERVICE_AUTH_PRIVATE_KEY']),
    ACCOUNTS_SERVICE_URL: buildURL(ports.services.accounts),
    FEATURES_URL: buildURL(ports.services.features),
    GAME_URL: buildURL(ports.services.game),
    LOGGING: 'warn',
    NODE_ENV: 'production',
    PORT: String(ports.web),
    PUBLIC_URL: buildURL(ports.web),
    SESSION_SECRET: 'e2e-session-secret-32-characters',
    SIGNING_KEY: request.keys.web.privateKey,
    UMAMI_URL: buildURL(ports.umami),
  };
}

export function buildServiceFile(
  dataDirectory: string,
  service: 'accounts' | 'features' | 'game',
): string {
  return join(dataDirectory, `${service}.db`);
}

function buildURL(port: number): string {
  return `http://127.0.0.1:${port}`;
}

function pickStackEnv(text: string, names: ReadonlyArray<string>): Record<string, string> {
  const parsed = parseEnv(text);

  return Object.fromEntries(
    names.map((name) => {
      const value = parsed[name];

      if (value === undefined) {
        throw new Error(`apps/web/stack.env sets no ${name}`);
      }

      return [name, value];
    }),
  );
}
