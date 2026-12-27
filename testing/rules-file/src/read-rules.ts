import type { Rules } from '@vers/rules';
import { isRules } from '@vers/rules/contract';

export async function readRules(source: string): Promise<Rules> {
  const encoded = Buffer.from(source).toString('base64');

  const loaded: unknown = await import(`data:text/javascript;base64,${encoded}`);

  if (!isRules(loaded)) {
    throw new Error('Invalid rules exports');
  }

  return loaded;
}

export async function readRulesSource(path: string) {
  const bytes = await Bun.file(path).bytes();

  // Preserve a leading byte order mark so the digest covers every byte.
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}
