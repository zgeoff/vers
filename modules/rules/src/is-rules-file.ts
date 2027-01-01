import { isRules } from './is-rules';
import type { RulesFile } from './types';

// Asks for everything that the rules file of this checkout exports, for a tool that plays fights
// of its own.
export function isRulesFile(value: unknown): value is RulesFile {
  return isRules(value) && typeof Reflect.get(value, 'buildEncounter') === 'function';
}
