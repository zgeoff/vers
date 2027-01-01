import { Spinner } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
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

// Each plate is capped at a sixth of the row (minus the five gaps between six) and the group centres,
// so a few enemies stay plate-sized instead of stretching. More than fit at a readable width wrap.
const encounterRow = css({
  '& > *': { flex: '1', maxWidth: '[calc((100% - 3.75rem) / 6)]', minWidth: '[min(110px, 100%)]' },
  alignItems: 'stretch',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '3',
  justifyContent: 'center',
});

// The last fight stands beside the avatar where the screen has room, so it's read without a scroll.
const avatarRow = css({
  '& > *': { maxWidth: '[640px]' },
  '& > :first-child': { flex: '[2 1 360px]' },
  '& > :not(:first-child)': { flex: '[1 1 260px]' },
  alignItems: 'flex-start',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '4',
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
  readonly lastFight?: ReactNode;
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
      <div className={avatarRow}>
        <div>
          <AvatarUnitPlate avatar={fight.avatar} elapsed={fight.elapsed} />
        </div>
        {props.lastFight}
      </div>
    </div>
  );
}
