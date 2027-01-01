import { useState } from 'react';
import { useSavedCopy } from '../../device/reads/use-saved-copy';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { SessionLine } from './session-line';

// The game never opens a newer version by itself, because the player may be in the middle of a fight.
export function UpdateLine() {
  const update = useGameParts().copy.update;
  const hasUpdate = useSavedCopy().hasUpdate;
  const mustUpdate = usePlayStore((state) => state.status?.mustUpdate === true);
  const isOffline = usePlayStore((state) => state.status?.isOffline === true);
  const [hasPressedOffline, setHasPressedOffline] = useState(false);

  // a version that is on the device already opens with no connection
  if (mustUpdate && !hasUpdate) {
    return (
      <SessionLine
        action="Update"
        failure={
          isOffline && hasPressedOffline
            ? 'Updating needs a connection. Try again once you are online.'
            : null
        }
        onAct={() => {
          if (isOffline) {
            setHasPressedOffline(true);
          } else {
            update();
          }
        }}
        text="This version of the game is too old to send your play. Your play stays saved. Connect, then update."
      />
    );
  }

  if (mustUpdate) {
    return (
      <SessionLine
        action="Update"
        onAct={update}
        text="This version of the game is too old to send your play. Your play stays saved."
      />
    );
  }

  if (!hasUpdate) {
    return null;
  }

  return <SessionLine action="Update" onAct={update} text="A new version of the game is ready." />;
}
