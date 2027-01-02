import type { Json } from '@vers/canonical-json';
import type { RunBreak } from '@vers/rules';

// every version of the rules keeps a break under this name, so no rules file has to load to see one
export function pickRunBreak(core: Json): Pick<RunBreak, 'nodeID'> | null {
  if (core === null || typeof core !== 'object' || !('runBreak' in core)) {
    return null;
  }

  const waiting = core['runBreak'];

  return waiting !== null &&
    typeof waiting === 'object' &&
    'nodeID' in waiting &&
    typeof waiting['nodeID'] === 'string'
    ? { nodeID: waiting['nodeID'] }
    : null;
}
