import type { Rules } from './types';

// Asks for the functions that the game calls. A file that was released earlier may export others
// too, and the game must still be able to play under it.
export function isRules(value: unknown): value is Rules {
  const methods = [
    'applyEntry',
    'buildStageInput',
    'collectFacts',
    'collectReads',
    'completeDraft',
    'createCore',
    'createStage',
    'pickEntryRole',
    'pickLevel',
    'readCore',
    'readRecord',
    'rollDrops',
  ] satisfies Array<keyof Rules>;

  return (
    typeof value === 'object' &&
    value !== null &&
    methods.every((name) => typeof Reflect.get(value, name) === 'function')
  );
}
