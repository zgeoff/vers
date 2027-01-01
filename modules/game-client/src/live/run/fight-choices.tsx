import { Text } from '@vers/design-system';
import { GameLink } from '../../address/game-link';
import { useContent } from '../../device/reads/use-content';
import { setAskedRun } from '../../device/state/set-asked-run';
import { usePlayStore } from '../../device/state/use-play-store';
import { useSelectedNode } from '../../map';

// each kind of fight that the player can start on the selected node, by the name that the content gives
export function FightChoices() {
  const node = useSelectedNode().node;
  const content = useContent().data;
  const isOffline = usePlayStore((state) => state.status?.isOffline === true);

  if (node === null || content === undefined) {
    return null;
  }

  if (content === null) {
    return (
      <Text>
        {isOffline
          ? 'Connect to the network to get the fights for this avatar.'
          : 'The fights for this avatar are on their way.'}
      </Text>
    );
  }

  return content.activities.map((activity) => (
    <GameLink
      key={activity.activityID}
      look="button"
      onOpen={() => {
        setAskedRun({ nodeID: node.id, activityID: activity.activityID });
      }}
      to="/explore/current"
    >
      {activity.title}
    </GameLink>
  ));
}
