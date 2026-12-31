import { isRecord } from '@zgeoff/std';
import type { PlayerRoutes } from './types';

export function isPlayerRoutes(calls: unknown): calls is PlayerRoutes {
  return isRecord(calls) && typeof calls['handlePlayerCall'] === 'function';
}
