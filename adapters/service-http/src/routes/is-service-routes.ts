import { isRecord } from '@zgeoff/std';
import type { ServiceRoutes } from './types';

export function isServiceRoutes(calls: unknown): calls is ServiceRoutes {
  return isRecord(calls) && typeof calls['handleServiceCall'] === 'function';
}
