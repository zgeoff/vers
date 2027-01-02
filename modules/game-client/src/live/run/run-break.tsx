import { useMutation } from '@tanstack/react-query';
import { Button, Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { GameLink } from '../../address/game-link';
import { useContent } from '../../device/reads/use-content';
import { useGameParts } from '../../device/use-game-parts';
import { formatRefusal } from './format-refusal';
import { LiveWaitField } from './live-wait-field';

const panel = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '3',
  maxWidth: '[640px]',
});

const actions = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '3',
});

interface RunBreakProps {
  readonly activityID: string;
  readonly avatarID: string;
  readonly lastFight: ReactNode;
  readonly stagesWon: number;
}

export function RunBreak(props: Readonly<RunBreakProps>) {
  const device = useGameParts().device;
  const activities = useContent().data?.activities ?? [];
  const avatarID = props.avatarID;
  const activity = activities.find((entry) => entry.activityID === props.activityID);

  const choose = useMutation({
    networkMode: 'always',
    mutationFn: (choice: 'end' | 'go-on') =>
      choice === 'end'
        ? device.endRun({ avatarID })
        : device.startStage({ avatarID, run: { kind: 'next' }, leavesStageID: null }),
  });

  const hasFailed = choose.isError || (choose.data !== undefined && choose.data.kind !== 'written');
  const reason = choose.data?.kind === 'refused' ? formatRefusal(choose.data.reason) : null;

  return (
    <section aria-label="Between stages" className={panel}>
      <Heading level={2}>
        {activity
          ? `Stage ${props.stagesWon} of ${activity.stages} won`
          : `Stage ${props.stagesWon} won`}
      </Heading>
      <Text>
        The run waits for you. What you have earned is yours, whether you go on or end it here.
      </Text>
      <div className={actions}>
        <Button
          disabled={choose.isPending}
          onClick={() => {
            choose.mutate('go-on');
          }}
          type="button"
        >
          Go on
        </Button>
        <GameLink look="button" to="/avatar">
          Change gear
        </GameLink>
        <Button
          disabled={choose.isPending}
          onClick={() => {
            choose.mutate('end');
          }}
          type="button"
          variant="secondary"
        >
          End run
        </Button>
      </div>
      {hasFailed && <Text role="alert">{reason ?? 'That did not go through. Try again.'}</Text>}
      <LiveWaitField isWaiting />
      {props.lastFight}
    </section>
  );
}
