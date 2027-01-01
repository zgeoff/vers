import { Text } from '@vers/design-system';
import { GameLink } from '../address/game-link';
import { useSelectedNode } from '../map';

interface SelectedNodeInfoProps {
  readonly onStart?: ((nodeID: string) => void) | undefined;
}

export function SelectedNodeInfo(props: Readonly<SelectedNodeInfoProps>) {
  const node = useSelectedNode().node;

  if (node === null) {
    return null;
  }

  return (
    <div>
      <Text data-testid="selected-node-id">World Map Node ({node.id})</Text>
      <Text data-testid="selected-node-difficulty">Difficulty {node.difficulty}</Text>
      <GameLink onOpen={() => props.onStart?.(node.id)} to="/explore/current">
        Click to start
      </GameLink>
    </div>
  );
}
