import type { ReactNode } from 'react';
import { DevTools, NodeTooltip } from '../map';
import { SelectedNodeInfo } from './selected-node-info';

interface ExplorePanelProps {
  // how the player starts a fight on the node, in place of the one link
  readonly children?: ReactNode;
}

export function ExplorePanel(props: Readonly<ExplorePanelProps>) {
  return (
    <>
      <NodeTooltip />
      <SelectedNodeInfo>{props.children}</SelectedNodeInfo>
      {import.meta.env.DEV && <DevTools />}
    </>
  );
}
