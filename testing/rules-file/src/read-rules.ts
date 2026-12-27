import type { Rules } from '@vers/rules';

export async function readRules(source: string): Promise<Rules> {
  const encoded = Buffer.from(source).toString('base64');

  const loaded: unknown = await import(`data:text/javascript;base64,${encoded}`);

  if (!isRules(loaded)) {
    throw new Error('Invalid rules exports');
  }

  return loaded;
}

function isRules(value: unknown): value is Rules {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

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
    Object.keys(value).length === methods.length &&
    methods.every((name) => typeof Reflect.get(value, name) === 'function')
  );
}
