import { useMutation } from '@tanstack/react-query';
import type { DeviceLink, ShownAvatar } from '@vers/device-contract';
import { pickCurrentRun } from '../../device/pick-current-run';
import { setEngagedNode } from '../../device/state/set-engaged-node';
import type { AskedRun } from '../../device/types';
import { useGameParts } from '../../device/use-game-parts';
import { formatRefusal } from './format-refusal';

interface StartRun {
  // from the tap until the page shows the run
  readonly isStarting: boolean;
  readonly hasTried: boolean;

  // null unless the last try failed. Its text is null when only another try can tell why.
  readonly failure: { readonly text: string | null; readonly run: AskedRun } | null;
  readonly start: (run: AskedRun) => void;
}

interface Tap {
  // as it stood at the tap, which tells whether the page has read the save again since
  readonly avatar: ShownAvatar;
  readonly run: AskedRun;
}

// Starts a run on a node, over the fight that is open. The player is then taken to it once.
export function useStartRun(avatar: ShownAvatar): StartRun {
  const parts = useGameParts();
  const device = parts.device;

  const tap = useMutation({
    networkMode: 'always',
    mutationFn: async (input: Tap) => {
      const path = parts.address.read();

      let answer = await startStage(device, input);

      // A new avatar is saved before its rules and content arrive, and the news brings what it lacks.
      if (answer.kind === 'refused' && answer.reason === 'needs-connection') {
        await device.askForNews();

        // a player who has gone elsewhere meanwhile asks for no fight any more
        if (parts.address.read() === path) {
          answer = await startStage(device, input);
        }
      }

      // A repeat can open its next fight before the page has read the save again. The player saw that
      // run, and agreed to leave it. A run that another tab has started since is a new choice.
      if (answer.kind === 'refused' && answer.reason === 'another-fight-is-open') {
        const latest = await device.readAvatar({ avatarID: input.avatar.identity.avatarID });

        if (
          latest &&
          !('kind' in latest) &&
          isSameRun(input.avatar, latest) &&
          parts.address.read() === path
        ) {
          answer = await startStage(device, { ...input, avatar: latest });
        }
      }

      if (answer.kind === 'written') {
        setEngagedNode(null);
      }

      return answer;
    },
  });

  const isWritten = tap.data?.kind === 'written';
  const hasFailed = tap.isError || (tap.data !== undefined && !isWritten);

  return {
    isStarting: tap.isPending || (isWritten && tap.variables?.avatar === avatar),
    hasTried: !tap.isIdle,
    failure:
      hasFailed && tap.variables ? { text: formatFailure(tap.data), run: tap.variables.run } : null,
    start: (run) => {
      tap.mutate({ avatar, run });
    },
  };
}

type Answer = Awaited<ReturnType<DeviceLink['startStage']>>;

function startStage(device: Pick<DeviceLink, 'startStage'>, input: Tap): Promise<Answer> {
  return device.startStage({
    avatarID: input.avatar.identity.avatarID,
    run: { kind: 'start', activityID: input.run.activityID, nodeID: input.run.nodeID },
    leavesStageID: pickCurrentRun(input.avatar)?.stageID ?? null,
  });
}

function isSameRun(seen: ShownAvatar, latest: ShownAvatar): boolean {
  const before = pickCurrentRun(seen);
  const now = pickCurrentRun(latest);

  // a run that has ended leaves nothing to give up
  return now === null || (before?.nodeID === now.nodeID && before.activityID === now.activityID);
}

function formatFailure(answer: Answer | undefined): string | null {
  if (answer?.kind === 'stopped') {
    return 'This device could not save.';
  }

  return answer?.kind === 'refused' ? formatRefusal(answer.reason) : null;
}
