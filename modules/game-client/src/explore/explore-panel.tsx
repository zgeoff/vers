import { DevTools, NodeTooltip } from '../map';
import { SelectedNodeInfo } from './selected-node-info';

export function ExplorePanel() {
  return (
    <>
      <NodeTooltip />
      <SelectedNodeInfo />
      {import.meta.env.DEV && <DevTools />}
    </>
  );
}
