import { useAddress } from '../../address/use-address';
import { setStartNode } from '../../device/state/set-start-node';
import { ExploreNodeFocus, ExplorePanel } from '../../explore';
import { pickNodeID } from './pick-node-id';

export function ExplorePage() {
  const nodeID = pickNodeID(useAddress().current);

  return (
    <>
      <ExplorePanel onStart={setStartNode} />
      {nodeID !== null && <ExploreNodeFocus nodeID={nodeID} />}
    </>
  );
}
