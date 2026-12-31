import { serverFileShape } from '@vers/file-copies-litestream';
import { buildSettingsShape } from '@vers/service-http';
import { z } from 'zod';
import type { EnvContract } from './types';

// The services of the new game, and whether each keeps a file.
const coreServices = { game: true, features: true, keys: false, replay: false };

export function isCoreService(name: string): name is keyof typeof coreServices {
  return Object.hasOwn(coreServices, name);
}

export function buildCoreEnvContract(service: keyof typeof coreServices): EnvContract {
  const shape = {
    ...buildSettingsShape(service),
    ...(coreServices[service] && serverFileShape),
  };

  const issues = z.object(shape).safeParse({}).error?.issues ?? [];

  const missing = new Set(issues.map((issue) => issue.path[0]));

  const keys = Object.keys(shape).toSorted();

  return {
    optional: keys.filter((key) => !missing.has(key)),
    required: keys.filter((key) => missing.has(key)),
  };
}
