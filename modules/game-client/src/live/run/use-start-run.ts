import { useMutation } from '@tanstack/react-query';
import type { ShownAvatar } from '@vers/device-contract';
import { pickCurrentRun } from '../../device/pick-current-run';
import { useContent } from '../../device/reads/use-content';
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
  const activityID = useContent().data?.activityIDs[0];

  const tap = useMutation({
    networkMode: 'always',
    mutationFn: async (input: Tap) => {
      // the content comes with the first news of the avatar
      if (activityID === undefined) {
        return { kind: 'refused', reason: 'needs-connection' } as const;
      }

      const answer = await device.startStage({
        avatarID: input.avatar.identity.avatarID,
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

type Answer = Awaited<ReturnType<ReturnType<typeof useGameParts>['device']['startStage']>>;

function formatFailure(answer: Answer | undefined): string | null {
  if (answer?.kind === 'stopped') {
    return 'This device could not save.';
  }

  return answer?.kind === 'refused' ? formatRefusal(answer.reason) : null;
}
