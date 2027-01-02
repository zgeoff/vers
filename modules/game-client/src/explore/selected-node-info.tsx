import { Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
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

  // a phone shows the menu over the end of the page
  marginBottom: { base: '24', md: '4' },

  maxWidth: '[640px]',
  padding: '4',
  width: 'fit',
});

interface SelectedNodeInfoProps {
  readonly children?: ReactNode;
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
      {props.children ?? (
        <GameLink look="button" to="/explore/current">
          Click to start
        </GameLink>
      )}
    </div>
  );
}
