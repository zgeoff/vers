import { join } from 'node:path';

export function buildServiceFile(
  dataDirectory: string,
  service: 'accounts' | 'features' | 'game',
): string {
  return join(dataDirectory, `${service}.db`);
}
