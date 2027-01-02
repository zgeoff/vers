import { Spinner, Text } from '@vers/design-system';
import type { ShownAvatar } from '@vers/device-contract';
import { css } from '@vers/styled-system/css';
import { ignoreRejection } from '@zgeoff/std';
import { useEffect, useState } from 'react';
import { useAddress } from '../../address/use-address';
import { pickCurrentRun } from '../../device/pick-current-run';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { setEngagedNode } from '../../device/state/set-engaged-node';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { Engagement, EngagementView } from '../../fight';
import { findMapNode, setSelectedNode, useRegionKey } from '../../map';
import { EndedRun } from '../fight/ended-run';
import { LastFight } from '../fight/last-fight';
import { LiveEngagement } from '../fight/live-engagement';
import { pickFightOutcome } from '../fight/pick-fight-outcome';
import { pickRunOutcome } from '../fight/pick-run-outcome';
import { collectUnsettledCloses } from '../rewards/collect-unsettled-closes';
import { EndRunDialog } from '../run/end-run-dialog';
import { RunBreak } from '../run/run-break';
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
  const ended = usePlayStore((state) => state.ended);
  const doing = usePlayStore((state) => state.status?.doing);
  const catchUp = doing?.kind === 'catching-up' ? doing : null;

  // The catch-up that the player was asked about. The question goes away with it, because a run
  // that has caught up loses nothing.
  const [askedFromMs, setAskedFromMs] = useState<number | null>(null);
  const startRun = useStartRun(avatar);
  const run = pickCurrentRun(avatar);
  const outcome = pickRunOutcome(avatar, watched);
  const lastFight = pickFightOutcome(avatar, ended);
  const hasNoRun = run === null && outcome === null;
  const runNodeID = run?.nodeID ?? null;
  const mapSeed = avatar.identity.mapSeed;

  // the map picks its origin as it opens for an avatar
  const isMapOpen = useRegionKey() === avatarID;
  const engagedNodeID = usePlayStore((state) => state.engagedNodeID);

  useEffect(() => {
    if (hasNoRun) {
      address.replace('/explore');
    }
  }, [address, hasNoRun]);

  useEffect(() => {
    // A page that has just loaded has no node picked, and a step back from the fight shows the one
    // that is.
    if (isMapOpen && runNodeID !== null && engagedNodeID !== runNodeID) {
      setSelectedNode(findMapNode(mapSeed, runNodeID) ?? null);
      setEngagedNode(runNodeID);
    }
  }, [engagedNodeID, isMapOpen, mapSeed, runNodeID]);

  const last = lastFight && <LastFight avatar={avatar} outcome={lastFight} />;

  if (run && run.waitsAfter !== null) {
    return (
      <RunBreak
        activityID={run.activityID}
        avatarID={avatarID}
        lastFight={last}
        stagesWon={run.waitsAfter}
      />
    );
  }

  if (run) {
    const endRun = () => {
      // the player goes back to the map at once, and the map shows a run that went on
      ignoreRejection(
        runLeave(device, avatarID, run.nodeID),
        'the rail still offers a run that goes on',
      );

      address.replace('/explore');
    };

    return (
      <>
        <LiveEngagement
          avatarName={avatar.identity.name}
          onEndRun={() => {
            if (catchUp) {
              setAskedFromMs(catchUp.fromMs);
            } else {
              endRun();
            }
          }}
          run={run}
          lastFight={last}
        />
        {catchUp && catchUp.fromMs === askedFromMs && (
          <EndRunDialog
            leftMs={catchUp.toMs - catchUp.atMs}
            onCancel={() => {
              setAskedFromMs(null);
            }}
            onEndRun={endRun}
          />
        )}
      </>
    );
  }

  return outcome ? (
    <>
      <EndedRun
        avatar={avatar}
        isRetryPending={startRun.isStarting || catchUp !== null}
        onBackToMap={() => {
          address.replace('/explore');
        }}
        onRetry={() => {
          startRun.start(outcome);
        }}
        outcome={outcome}
      />
      {startRun.failure && (
        <Text role="alert">{startRun.failure.text ?? 'Couldn’t start this activity.'}</Text>
      )}
    </>
  ) : null;
}
