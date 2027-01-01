import { useAccountID } from '../../device/reads/use-account-id';
import { useSavedCopy } from '../../device/reads/use-saved-copy';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { SessionLine } from './session-line';
import { useSitePage } from './use-site-page';

// The game never opens a newer version by itself, because the player may be in the middle of a fight.
export function UpdateLine() {
  const device = useGameParts().device;
  const update = useGameParts().copy.update;
  const accountID = useAccountID() ?? '';
  const hasUpdate = useSavedCopy().hasUpdate;
  const mustUpdate = usePlayStore((state) => state.status?.mustUpdate === true);

  // The device learns of a lost connection only from its next call, so the press makes one. Any
  // answer will do, and a game this old gets the one that says so.
  const download = useSitePage(async () => {
    const answer = await device.server.listAvatars({ accountID });

    if (answer.kind === 'no-answer') {
      return false;
    }

    update();

    return true;
  });

  // a version that is on the device already opens with no connection
  if (mustUpdate && !hasUpdate) {
    return (
      <SessionLine
        action="Update"
        failure={download.failure}
        onAct={() => {
          download.open();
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
