import { DevTools, NodeTooltip } from '../map';
import { SelectedNodeInfo } from './selected-node-info';

interface ExplorePanelProps {
  // the player asked for a fight on the node they picked
  readonly onStart?: () => void;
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
