import { Spinner } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ComponentType } from 'react';
import { AvatarUnitPlate } from './components/avatar-unit-plate';
import { EnemyUnitPlate } from './components/enemy-unit-plate';
import { useActivity } from './state/use-activity';
import { useAvatar } from './state/use-avatar';
import type { LifeReadoutComponent } from './types';

const view = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  userSelect: 'none',
  width: 'full',
});

// A wave holds at most six enemies, so each plate is capped at a sixth of the row (minus the five
// gaps between six) and the group centres — a short wave stays plate-sized instead of stretching.
const encounterRow = css({
  '& > *': { flex: '1', maxWidth: '[calc((100% - 3.75rem) / 6)]', minWidth: '0' },
  alignItems: 'stretch',
  display: 'flex',
  gap: '3',
  justifyContent: 'center',
});

const avatarArea = css({
  maxWidth: '[640px]',
});

interface EngagementViewProps {
  readonly header: ComponentType<{
    name: string;
    progress: string;
    xp: number;
    onEndRun?: () => void;
  }>;
  readonly life: LifeReadoutComponent;
  readonly avatarName?: string;
  readonly onEndRun?: () => void;
}

export function EngagementView(props: Readonly<EngagementViewProps>) {
  const MissionHeader = props.header;
  const activity = useActivity();
  const avatar = useAvatar();

  if (activity === null || avatar === null) {
    return <Spinner />;
  }

  const waves = activity.waves.length;
  const cleared = waves - activity.wavesRemaining;

  // Enemies render in kill order so the next target reads left-to-right.
  const enemies = activity.currentWave?.enemies.toReversed() ?? [];

  return (
    <div className={view}>
      <MissionHeader
        name={activity.name}
        progress={`${cleared} of ${waves} waves cleared · ${activity.enemiesRemaining} enemies left`}
        xp={activity.rewards.xp}
        {...(props.onEndRun && { onEndRun: props.onEndRun })}
      />
      <div className={encounterRow}>
        {enemies.map((enemy) => (
          <EnemyUnitPlate life={props.life} enemy={enemy} key={enemy.id} />
        ))}
      </div>
      <div className={avatarArea}>
        <AvatarUnitPlate
          life={props.life}
          avatar={avatar}
          {...(props.avatarName !== undefined && { displayName: props.avatarName })}
        />
      </div>
    </div>
  );
}
