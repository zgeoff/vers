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
  const device = useGameParts().device;

  const tap = useMutation({
    networkMode: 'always',
    mutationFn: async (input: Tap) => {
      const avatarID = input.avatar.identity.avatarID;

      const activityID = await readActivityID(device, avatarID);

      if (activityID === undefined) {
        return { kind: 'refused', reason: 'needs-connection' } as const;
      }

      const answer = await device.startStage({
        avatarID,
        run: { kind: 'start', activityID, nodeID: input.nodeID },
        leavesStageID: pickCurrentRun(input.avatar)?.stageID ?? null,
      });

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

// A new avatar's content arrives just before its first fight, so what the page read of it can be out
// of date. A device that still has none gets it when it is asked for the avatar.
async function readActivityID(
  device: Pick<DeviceLink, 'chooseAvatar' | 'readContent'>,
  avatarID: string,
): Promise<string | undefined> {
  const saved = await device.readContent({ avatarID });

  if (saved && 'activityIDs' in saved) {
    return saved.activityIDs[0];
  }

  await device.chooseAvatar({ avatarID });

  const fetched = await device.readContent({ avatarID });

  return fetched && 'activityIDs' in fetched ? fetched.activityIDs[0] : undefined;
}

type Answer = Awaited<ReturnType<ReturnType<typeof useGameParts>['device']['startStage']>>;

function formatFailure(answer: Answer | undefined): string | null {
  if (answer?.kind === 'stopped') {
    return 'This device could not save.';
  }

  return answer?.kind === 'refused' ? formatRefusal(answer.reason) : null;
}
