import { parseEnv } from 'node:util';
import type { StackPorts, StackServiceName } from './types';

export const stackServiceNames = [
  'accounts',
  'activity',
  'avatar',
  'keys',
  'replay',
] as const satisfies ReadonlyArray<StackServiceName>;

// the folder under services/ that serves each one; the keys and replay services keep their legacy
// folders until the avatar-chain switch
export const stackServiceFolders: Readonly<Record<StackServiceName, string>> = {
  accounts: 'accounts',
  activity: 'activity',
  avatar: 'avatar',
  keys: 'keys-old',
  replay: 'replay-old',
};

// the engine hash that the web build bakes in and the replay service serves, so a run that the
// browser plays replays on this tree's own engine
export const localEngineHash = 'verify-local';

// opens the QA routes of the run's own web app, which listens on loopback only
export const localQASeedToken = 'verify-local-qa-seed-token-32-characters';

interface ServiceEnvRequest {
  readonly service: StackServiceName;
  readonly ports: StackPorts;
  readonly accountsFile: string;
  readonly databaseURL: string;
  readonly developmentEnvText: string;
  readonly stackEnvText: string;
}

export function buildServiceEnv(request: ServiceEnvRequest): Record<string, string> {
  const development = parseEnv(request.developmentEnvText);
  const keys = parseEnv(request.stackEnvText);

  return {
    ...toDefinedEnv(development),
    ...toDefinedEnv(keys),
    ...buildServiceURLs(request.ports),
    NODE_ENV: 'development',
    HOSTNAME: '127.0.0.1',
    PORT: String(request.ports.services[request.service]),
    DATABASE_URL: request.databaseURL,
    FILE: request.accountsFile,
    LOG_LEVEL: 'warn',
    RESEND_API_KEY: 'stub-key',
    RESEND_BASE_URL: `http://127.0.0.1:${request.ports.resend}`,
    SIM_ENGINE_HASH: localEngineHash,
  };
}

interface WebEnvRequest {
  readonly ports: StackPorts;
  readonly stackEnvText: string;
}

// the live renderer stays on: only the world map it draws reveals nodes and caches their start
// inputs, so with it off no run can start.
export function buildWebEnv(request: WebEnvRequest): Record<string, string> {
  const keys = parseEnv(request.stackEnvText);

  return {
    ...toDefinedEnv(keys),
    ...buildServiceURLs(request.ports),
    NODE_ENV: 'production',
    LOGGING: 'warn',
    PORT: String(request.ports.web),
    PUBLIC_URL: `http://127.0.0.1:${request.ports.web}`,
    QA_SEED_TOKEN: localQASeedToken,
    SESSION_SECRET: 'e2e-session-secret-32-characters',
    UMAMI_URL: `http://127.0.0.1:${request.ports.umami}`,
  };
}

function buildServiceURLs(ports: StackPorts): Record<string, string> {
  return Object.fromEntries(
    stackServiceNames.map((service) => [
      `${service.toUpperCase()}_SERVICE_URL`,
      `http://127.0.0.1:${ports.services[service]}`,
    ]),
  );
}

function toDefinedEnv(
  parsed: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(parsed).flatMap(([key, value]) => (value === undefined ? [] : [[key, value]])),
  );
}
