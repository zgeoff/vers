import { useAddress } from '../../address/use-address';
import { ExploreNodeFocus, ExplorePanel } from '../../explore';
import { FightChoices } from '../run/fight-choices';
import { pickNodeID } from './pick-node-id';

export function ExplorePage() {
  const nodeID = pickNodeID(useAddress().current);

  return (
    <>
      <ExplorePanel>
        <FightChoices />
      </ExplorePanel>
      {nodeID !== null && <ExploreNodeFocus nodeID={nodeID} />}
    </>
  );
}
