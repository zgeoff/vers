import { isRecord } from '@zgeoff/std';

export function parseJSONObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);

    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}
