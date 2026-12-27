import type { Rules } from './types';

export function isRules(value: unknown): value is Rules {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const methods = [
    'applyEntry',
    'buildFightSample',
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
    Object.keys(value).length === methods.length &&
    methods.every((name) => typeof Reflect.get(value, name) === 'function')
  );
}
