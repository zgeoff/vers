import { Spinner } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { AvatarUnitPlate } from './avatar-unit-plate';
import { EnemyUnitPlate } from './enemy-unit-plate';
import { MissionHeader } from './mission-header';
import type { FightUnit } from './types';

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
  readonly fight: {
    readonly name: string;
    readonly progress: string;
    readonly xp: number;
    readonly elapsed: number;
    readonly avatar: FightUnit;
    readonly enemies: ReadonlyArray<FightUnit>;
  } | null;
  readonly onEndRun?: () => void;
}

export function EngagementView(props: Readonly<EngagementViewProps>) {
  const fight = props.fight;

  if (fight === null) {
    return <Spinner />;
  }

  return (
    <div className={view}>
      <MissionHeader
        name={fight.name}
        progress={fight.progress}
        xp={fight.xp}
        {...(props.onEndRun && { onEndRun: props.onEndRun })}
      />
      <div className={encounterRow}>
        {fight.enemies.map((enemy) => (
          <EnemyUnitPlate elapsed={fight.elapsed} enemy={enemy} key={enemy.id} />
        ))}
      </div>
      <div className={avatarArea}>
        <AvatarUnitPlate avatar={fight.avatar} elapsed={fight.elapsed} />
      </div>
    </div>
  );
}
