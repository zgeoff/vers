import type { Json } from '@vers/canonical-json';
import { collectSelectableNodeIDs } from '@vers/worldmap';
import type { SavedNode } from '../types';
import type { ShownNode } from './types';

// each record is one that the avatar's rules have read
export function buildShownNodes(
  mapSeed: number,
  nodes: ReadonlyArray<SavedNode>,
): ReadonlyArray<ShownNode> {
  const cleared = new Set(
    nodes.filter((saved) => isCleared(saved.record)).map((saved) => saved.node.id),
  );

  const startable = collectSelectableNodeIDs(mapSeed, cleared);

  return nodes.map((saved) => ({
    nodeID: saved.node.id,
    node: { ...saved.node },
    isCleared: cleared.has(saved.node.id),
    canStart: startable.has(saved.node.id),
  }));
}

function isCleared(record: Json | undefined) {
  return (
    typeof record === 'object' &&
    record !== null &&
    'isCleared' in record &&
    record['isCleared'] === true
  );
}
