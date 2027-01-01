import { useSavedCopy } from '../../device/reads/use-saved-copy';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { SessionLine } from './session-line';

// The game never opens a newer version by itself, because the player may be in the middle of a fight.
export function UpdateLine() {
  const update = useGameParts().copy.update;
  const hasUpdate = useSavedCopy().hasUpdate;
  const mustUpdate = usePlayStore((state) => state.status?.mustUpdate === true);

  if (mustUpdate) {
    return (
      <SessionLine
        action="Update"
        onAct={update}
        text="This version of the game is too old to send your play. Your play stays saved. Connect, then update."
      />
    );
  }

  if (!hasUpdate) {
    return null;
  }

  return <SessionLine action="Update" onAct={update} text="A new version of the game is ready." />;
}
