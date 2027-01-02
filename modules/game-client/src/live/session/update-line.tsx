import { useSavedCopy } from '../../device/reads/use-saved-copy';
import { usePlayStore } from '../../device/state/use-play-store';
import { SessionLine } from './session-line';
import { useUpdate } from './use-update';

// The game never opens a newer version by itself, because the player may be in the middle of a fight.
export function UpdateLine() {
  const update = useUpdate();
  const hasUpdate = useSavedCopy().hasUpdate;
  const mustUpdate = usePlayStore((state) => state.status?.mustUpdate === true);

  const needsRules = usePlayStore(
    (state) =>
      state.status?.doing.kind === 'stopped' && state.status.doing.reason === 'update-needed',
  );

  if (!hasUpdate && !mustUpdate && !needsRules) {
    return null;
  }

  return (
    <SessionLine
      action={update.isOpening ? 'Updating…' : 'Update'}
      failure={update.failure}
      isBusy={update.isOpening}
      onAct={() => {
        update.open();
      }}
      text={formatText({ hasUpdate, mustUpdate, isOpening: update.isOpening })}
    />
  );
}

interface TextInput {
  readonly hasUpdate: boolean;
  readonly mustUpdate: boolean;
  readonly isOpening: boolean;
}

function formatText(input: TextInput): string {
  if (input.isOpening && !input.hasUpdate) {
    return 'Downloading the new version. This can take a few minutes, and you can go on meanwhile.';
  }

  if (input.mustUpdate) {
    const old = 'This version of the game is too old to send your play. Your play stays saved.';

    // a version that is on the device already opens with no connection
    return input.hasUpdate ? old : `${old} Connect, then update.`;
  }

  return input.hasUpdate
    ? 'A new version of the game is ready.'
    : 'This version of the game is too old to go on. Your play stays saved. Connect, then update.';
}
