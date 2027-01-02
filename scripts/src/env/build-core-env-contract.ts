import { serverFileShape } from '@vers/file-copies-litestream';
import { buildSettingsShape } from '@vers/service-http';
import { z } from 'zod';
import type { EnvContract } from './types';

const coreServices = {
  accounts: { keepsFile: true },
  game: { keepsFile: true },
  features: { keepsFile: true },
  keys: { keepsFile: false },
  replay: { keepsFile: false },
};

export function isCoreService(name: string): name is keyof typeof coreServices {
  return Object.hasOwn(coreServices, name);
}

export function buildCoreEnvContract(service: keyof typeof coreServices): EnvContract {
  const shape = {
    ...buildSettingsShape(service),
    ...(coreServices[service].keepsFile && serverFileShape),
  };

  const issues = z.object(shape).safeParse({}).error?.issues ?? [];

  const missing = new Set(issues.map((issue) => issue.path[0]));

  const keys = Object.keys(shape);

  // A service starts without these, and then its faults reach nobody. The replay service has no
  // secret to send them with.
  const reporting = service === 'replay' ? [] : ['OTEL_EXPORTER_OTLP_ENDPOINT', 'SENTRY_DSN'];

  return {
    optional: keys.filter((key) => !missing.has(key)).toSorted(),
    required: [...keys.filter((key) => missing.has(key)), ...reporting].toSorted(),
  };
}
