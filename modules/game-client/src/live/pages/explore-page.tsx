import { Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useAddress } from '../../address/use-address';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { usePlayStore } from '../../device/state/use-play-store';
import { ExploreNodeFocus, ExplorePanel } from '../../explore';
import { FightChoices } from '../run/fight-choices';
import { formatRefusal } from '../run/format-refusal';
import { pickNodeID } from './pick-node-id';

const line = css({ margin: '4' });

export function ExplorePage() {
  const nodeID = pickNodeID(useAddress().current);
  const choice = usePlayStore((state) => state.choice);
  const avatar = useSavedAvatar();

  // an avatar that this device never opened has no map to show yet
  const refusal =
    avatar.isFetched && !avatar.data && choice !== 'waiting' && choice !== 'chosen'
      ? formatRefusal(choice)
      : null;

  return (
    <>
      {refusal !== null && (
        <div className={line}>
          <Text role="alert">{refusal}</Text>
        </div>
      )}
      <ExplorePanel>
        <FightChoices />
      </ExplorePanel>
      {nodeID !== null && <ExploreNodeFocus nodeID={nodeID} />}
    </>
  );
}
