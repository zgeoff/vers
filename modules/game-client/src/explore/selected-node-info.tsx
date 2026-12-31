import { Text } from '@vers/design-system';
import { GameLink } from '../address/game-link';
import { useSelectedNode } from '../map';

export function SelectedNodeInfo() {
  const node = useSelectedNode().node;

  if (node === null) {
    return null;
  }

  return (
    <div>
      <Text data-testid="selected-node-id">World Map Node ({node.id})</Text>
      <Text data-testid="selected-node-difficulty">Difficulty {node.difficulty}</Text>
      <GameLink to="/explore/current">Click to start</GameLink>
    </div>
  );
}
