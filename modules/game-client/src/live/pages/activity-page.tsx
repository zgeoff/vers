import { Spinner, Text } from '@vers/design-system';
import type { ShownAvatar } from '@vers/device-contract';
import { css } from '@vers/styled-system/css';
import { ignoreRejection } from '@zgeoff/std';
import { useEffect } from 'react';
import { useAddress } from '../../address/use-address';
import { pickCurrentRun } from '../../device/pick-current-run';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { Engagement, EngagementView } from '../../fight';
import { EndedRun } from '../fight/ended-run';
import { LiveEngagement } from '../fight/live-engagement';
import { pickRunOutcome } from '../fight/pick-run-outcome';
import { collectUnsettledCloses } from '../rewards/collect-unsettled-closes';
import { runLeave } from '../run/run-leave';
import { useStartRun } from '../run/use-start-run';

const settlingIndicator = css({
  bottom: '4',
  position: 'fixed',
  right: '4',
  zIndex: '[50]',
});

export function ActivityPage() {
  const avatar = useSavedAvatar().data;

  return (
    <Engagement>
      {avatar ? <AvatarActivity avatar={avatar} /> : <EngagementView fight={null} />}
      {avatar && collectUnsettledCloses(avatar).length > 0 ? (
        <output className={settlingIndicator} data-testid="settling-indicator">
          <Spinner />
        </output>
      ) : null}
    </Engagement>
  );
}

function AvatarActivity(props: Readonly<{ avatar: ShownAvatar }>) {
  const avatar = props.avatar;
  const avatarID = avatar.identity.avatarID;
  const address = useAddress();
  const device = useGameParts().device;
  const watched = usePlayStore((state) => state.watched);
  const isCatchingUp = usePlayStore((state) => state.status?.doing.kind === 'catching-up');
  const startRun = useStartRun(avatar);
  const run = pickCurrentRun(avatar);
  const outcome = pickRunOutcome(avatar, watched);
  const hasNoRun = run === null && outcome === null;

  useEffect(() => {
    if (hasNoRun) {
      address.replace('/explore');
    }
  }, [address, hasNoRun]);

  if (run) {
    return (
      <LiveEngagement
        avatarName={avatar.identity.name}
        onEndRun={() => {
          // the player goes back to the map at once, and the map shows a run that went on
          ignoreRejection(
            runLeave(device, avatarID, run.nodeID),
            'the rail still offers a run that goes on',
          );

          address.replace('/explore');
        }}
        run={run}
      />
    );
  }

  return outcome ? (
    <>
      <EndedRun
        avatar={avatar}
        isRetryPending={startRun.isStarting || isCatchingUp}
        onBackToMap={() => {
          address.replace('/explore');
        }}
        onRetry={() => {
          startRun.start(outcome.nodeID);
        }}
        outcome={outcome}
      />
      {startRun.failure && (
        <Text role="alert">{startRun.failure.text ?? 'Couldn’t start this activity.'}</Text>
      )}
    </>
  ) : null;
}
