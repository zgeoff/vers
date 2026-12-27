import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Spinner } from '@vers/design-system';
import { EngagementView, useHasSettledResync, useRunOutcome } from '@vers/idle-client';
import { css } from '@vers/styled-system/css';
import { ignoreRejection } from '@zgeoff/std';
import { useEffect, useState } from 'react';
import { buildCurrentActivityQueryOptions } from '../../lib/activity/build-current-activity-query-options';
import { useActivityRewards } from '../../lib/activity/use-activity-rewards';
import { buildActiveAvatarQueryOptions } from '../../lib/avatar/build-active-avatar-query-options';
import { sendIdleStartActivity } from '../../lib/idle/send-idle-start-activity';
import { sendIdleStopActivity } from '../../lib/idle/send-idle-stop-activity';
import { useIdleWorkerHandle } from '../../lib/idle/use-idle-worker-handle';
import { activityClient } from '../../lib/rpc/clients/activity-client';
import { Engagement } from '../../shared/engagement';
import { LifeReadout } from '../../shared/life-readout';
import { MissionHeader } from '../../shared/mission-header';
import { RunOutcomePanel } from './run-outcome-panel';

const settlingIndicator = css({
  bottom: '4',
  position: 'fixed',
  right: '4',
  zIndex: '[50]',
});

export function ActivityPanel() {
  const navigate = useNavigate();
  const idleWorkerHandle = useIdleWorkerHandle();
  const avatarQuery = useQuery(buildActiveAvatarQueryOptions());
  const avatarID = avatarQuery.data?.id;
  const avatarName = avatarQuery.data?.name;

  const currentActivityQuery = useQuery({
    ...buildCurrentActivityQueryOptions(avatarID ?? ''),
    enabled: avatarID !== undefined,
  });

  const activity = currentActivityQuery.data;
  const liveActivity = idleWorkerHandle.activity;
  const rewardsQuery = useActivityRewards(activity?.id);
  const lastRunOutcome = useRunOutcome();
  const hasSettledResync = useHasSettledResync(avatarID);
  const [isRetryPending, setIsRetryPending] = useState(false);

  // the store outlives an avatar switch and a sign-in, so an outcome that names another avatar's
  // run is not this page's to show or retry
  const runOutcome =
    lastRunOutcome !== null && lastRunOutcome.avatarID === avatarID ? lastRunOutcome : null;

  // a client-authored start reaches the server only on its first flush, and a run waiting in the
  // outbox installs only on the worker's resync, so the map is the destination once that resync
  // has settled and neither the worker nor the server holds a run, nor did one just end
  const hasNoRun =
    idleWorkerHandle.initialized &&
    hasSettledResync &&
    liveActivity === undefined &&
    activity === null &&
    runOutcome === null;

  useEffect(() => {
    if (hasNoRun) {
      navigate({ to: '/explore' });
    }
  }, [hasNoRun, navigate]);

  // both heads count from the activity's own start; the rewards poll advances the verified head
  // between refetches of the activity row itself
  const verifiedHead = Math.max(activity?.verifiedHead ?? 0, rewardsQuery.data?.verifiedHead ?? 0);

  const pendingCount =
    activity === null || activity === undefined
      ? 0
      : Math.max(0, activity.appendedHead - verifiedHead);

  // the worker owns the stop end to end, so navigation never waits on the network. With no
  // transport mounted there is no local simulation to halt, and the targeted server stop goes out
  // directly, fire-and-forget: a failure must not strand the player on the dead engagement screen.
  const activityID = liveActivity?.id ?? activity?.id;

  const endRun =
    avatarID === undefined || activityID === undefined
      ? undefined
      : () => {
          const client = idleWorkerHandle.client;

          if (client === undefined) {
            ignoreRejection(
              activityClient.stopActivity({ activityID, avatarID }),
              'a failed stop must not strand the player on the dead engagement screen',
            );
          } else {
            ignoreRejection(
              sendIdleStopActivity(
                client,
                avatarID,
                activityID,
                idleWorkerHandle.writerAbortSignal,
              ),
              'the worker keeps a stop it received and sends it again at each reconnect',
            );
          }

          navigate({ to: '/explore' });
        };

  // the ended run names its own node, so a retry never depends on the server row the stop closed
  const endedScope = runOutcome?.scope;
  const client = idleWorkerHandle.client;

  const retry =
    runOutcome === null || endedScope === undefined || client === undefined
      ? undefined
      : () => {
          setIsRetryPending(true);

          const runRetry = async (): Promise<void> => {
            try {
              await sendIdleStartActivity(
                client,
                { avatarID: runOutcome.avatarID, ...endedScope },
                idleWorkerHandle.writerAbortSignal,
              );
            } finally {
              setIsRetryPending(false);
            }
          };

          ignoreRejection(
            runRetry(),
            'an aborted or refused start leaves the outcome up, and the button re-arms',
          );
        };

  return (
    <Engagement>
      {runOutcome === null ? (
        <EngagementView
          header={MissionHeader}
          life={LifeReadout}
          {...(avatarName !== undefined && { avatarName })}
          {...(endRun !== undefined && { onEndRun: endRun })}
        />
      ) : (
        <RunOutcomePanel
          isRetryPending={isRetryPending}
          onBackToMap={() => {
            navigate({ to: '/explore' });
          }}
          {...(retry !== undefined && { onRetry: retry })}
          outcome={runOutcome}
        />
      )}
      {pendingCount > 0 ? (
        <output
          className={settlingIndicator}
          data-testid="settling-indicator"
          {...(import.meta.env.DEV && { title: `Settling… (${pendingCount})` })}
        >
          <Spinner />
        </output>
      ) : null}
    </Engagement>
  );
}
