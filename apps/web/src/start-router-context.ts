import { reportBrowserError } from '@vers/telemetry-otel/browser';
import type { RouterAppContext } from './routes/__root';

export function startRouterContext(): RouterAppContext {
  return { reportFault: reportBrowserError };
}
