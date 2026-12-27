import { createHash } from 'node:crypto';
import type { RulesSource } from '@vers/play/contract';
import { isRules } from '@vers/rules/contract';

export async function readReplayRules(
  file: RulesSource,
  importRules: (source: string) => Promise<unknown>,
) {
  if (createHash('sha256').update(file.source).digest('hex') !== file.hash) {
    throw new Error('Rules file hash differs');
  }

  const rules = await importRules(file.source);

  if (!isRules(rules)) {
    throw new Error('Invalid rules exports');
  }

  return rules;
}
