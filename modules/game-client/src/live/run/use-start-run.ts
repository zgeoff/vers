import { useMutation } from '@tanstack/react-query';
import type { DeviceLink, ShownAvatar } from '@vers/device-contract';
import { pickCurrentRun } from '../../device/pick-current-run';
import { setEngagedNode } from '../../device/state/set-engaged-node';
import { useGameParts } from '../../device/use-game-parts';
import { formatRefusal } from './format-refusal';

interface StartRun {
  // from the tap until the page shows the run
  readonly isStarting: boolean;
  readonly hasTried: boolean;

  // null unless the last try failed. Its text is null when only another try can tell why.
  readonly failure: { readonly text: string | null } | null;
  readonly start: (nodeID: string) => void;
}

interface Tap {
  // as it stood at the tap, which tells whether the page has read the save again since
  readonly avatar: ShownAvatar;
  readonly nodeID: string;
}

// Starts a run on a node, over the fight that is open. The player is then taken to it once.
export function useStartRun(avatar: ShownAvatar): StartRun {
  const parts = useGameParts();
  const device = parts.device;

  const tap = useMutation({
    networkMode: 'always',
    mutationFn: async (input: Tap) => {
      const path = parts.address.read();
      const isStillWanted = () => parts.address.read() === path;

      let answer = await startStage(device, input, isStillWanted);

      // A new avatar is saved before its rules and content arrive, and the news brings what it lacks.
      if (answer.kind === 'refused' && answer.reason === 'needs-connection') {
        await device.askForNews();

        answer = await startStage(device, input, isStillWanted);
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
    failure: hasFailed ? { text: formatFailure(tap.data) } : null,
    start: (nodeID) => {
      tap.mutate({ avatar, nodeID });
    },
  };
}

type Answer = Awaited<ReturnType<DeviceLink['startStage']>>;

async function startStage(
  device: Pick<DeviceLink, 'readContent' | 'startStage'>,
  input: Tap,
  isStillWanted: () => boolean,
): Promise<Answer> {
  const avatarID = input.avatar.identity.avatarID;

  const content = await device.readContent({ avatarID });

  const activityID = content && 'activityIDs' in content ? content.activityIDs[0] : undefined;

  // A player who has gone elsewhere meanwhile asks for no fight any more.
  if (activityID === undefined || !isStillWanted()) {
    return { kind: 'refused', reason: 'needs-connection' };
  }

  return device.startStage({
    avatarID,
    run: { kind: 'start', activityID, nodeID: input.nodeID },
    leavesStageID: pickCurrentRun(input.avatar)?.stageID ?? null,
  });
}

function formatFailure(answer: Answer | undefined): string | null {
  if (answer?.kind === 'stopped') {
    return 'This device could not save.';
  }

  return answer?.kind === 'refused' ? formatRefusal(answer.reason) : null;
}
