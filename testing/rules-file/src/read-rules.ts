import type { RulesFile } from '@vers/rules';
import { isRulesFile } from '@vers/rules/tools';
import { importRules } from '@vers/scripts/import-rules';

export async function readRules(source: string): Promise<RulesFile> {
  const loaded = await importRules(source);

  if (!isRulesFile(loaded)) {
    throw new Error('Invalid rules exports');
  }

  return loaded;
}

export async function readRulesSource(path: string) {
  const bytes = await Bun.file(path).bytes();

  // Preserve a leading byte order mark so the digest covers every byte.
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}
