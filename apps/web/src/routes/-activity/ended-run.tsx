import { RunOutcomePanel } from '@vers/game-client/fight';
import type { RunOutcome } from '@vers/idle-client';
import { RunOutcomeKind } from '@vers/idle-client';
import type { ComponentProps } from 'react';
import { useActivityRewards } from '../../lib/activity/use-activity-rewards';

interface EndedRunProps extends Omit<ComponentProps<typeof RunOutcomePanel>, 'outcome'> {
  readonly outcome: RunOutcome;
}

export function EndedRun(props: Readonly<EndedRunProps>) {
  const { outcome, ...panelProps } = props;
  const isRefused = outcome.kind === RunOutcomeKind.Refused;

  // a refused run has no server row, so there are no rewards to read for it
  const activityID = isRefused ? undefined : outcome.activityID;
  const query = useActivityRewards(activityID);

  if (isRefused) {
    return <RunOutcomePanel {...panelProps} outcome={{ kind: 'refused' }} />;
  }

  const isCompleted = outcome.kind === RunOutcomeKind.Completed;

  return (
    <RunOutcomePanel
      {...panelProps}
      outcome={{
        ending: isCompleted ? 'Every wave is down' : null,
        kind: isCompleted ? 'cleared' : 'fell',
        rewards: toRunRewards(query),
        xp: outcome.xp,
      }}
    />
  );
}

function toRunRewards(query: Readonly<ReturnType<typeof useActivityRewards>>) {
  if (query.isPending) {
    return { kind: 'reading' as const };
  }

  if (query.isError) {
    return { kind: 'failed' as const };
  }

  return {
    items: query.data.items.map((reward) => ({
      lines: reward.item.affixes.map((affix) => ({
        id: `${affix.affixID}-${affix.groupID}`,
        text: `${affix.affixID} +${affix.value}`,
      })),
      id: `${reward.chainIndex}-${reward.ordinal}`,
      name: `${reward.item.rarityID} ${reward.item.baseID}`,
    })),
    kind: 'read' as const,
  };
}
