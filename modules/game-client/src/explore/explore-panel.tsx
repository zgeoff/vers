import { DevTools, NodeTooltip } from '../map';
import { SelectedNodeInfo } from './selected-node-info';

interface ExplorePanelProps {
  // the player asked for a fight on the node
  readonly onStart?: (nodeID: string) => void;
}

export function ExplorePanel(props: Readonly<ExplorePanelProps>) {
  return (
    <>
      <NodeTooltip />
      <SelectedNodeInfo onStart={props.onStart} />
      {import.meta.env.DEV && <DevTools />}
    </>
  );
}
