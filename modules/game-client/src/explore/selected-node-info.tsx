import { Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { GameLink } from '../address/game-link';
import { useSelectedNode } from '../map';

const panel = css({
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: 'lg',
  borderWidth: '[1px]',
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  margin: '4',
  padding: '4',
  width: 'fit',
});

const startLink = css({
  backgroundColor: 'bg.panelElevated',
  borderColor: 'border',
  borderRadius: 'md',
  borderWidth: '[1px]',
  color: 'text.primary',
  fontWeight: 'semibold',
  paddingX: '4',
  paddingY: '2',
  textAlign: 'center',
  _hover: { borderColor: 'border.strong' },
});

interface SelectedNodeInfoProps {
  readonly onStart?: ((nodeID: string) => void) | undefined;
}

export function SelectedNodeInfo(props: Readonly<SelectedNodeInfoProps>) {
  const node = useSelectedNode().node;

  if (node === null) {
    return null;
  }

  return (
    <div className={panel}>
      <Text data-testid="selected-node-id">World Map Node ({node.id})</Text>
      <Text data-testid="selected-node-difficulty">Difficulty {node.difficulty}</Text>
      <GameLink className={startLink} onOpen={() => props.onStart?.(node.id)} to="/explore/current">
        Click to start
      </GameLink>
    </div>
  );
}
