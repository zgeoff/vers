import { DevTools, NodeTooltip } from '@vers/game-client/map';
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
