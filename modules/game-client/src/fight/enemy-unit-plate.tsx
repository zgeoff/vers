import { Sigil } from '@vers/design-system';
import { css, cx } from '@vers/styled-system/css';
import { HitNumbers } from './hit-numbers';
import { LifeReadout } from './life-readout';
import { SwingBar } from './swing-bar';
import type { FightUnit } from './types';

const STUB_RARITY = 'normal' as const;

const plate = css({
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: '[6px]',
  borderWidth: '[1px]',
  display: 'flex',
  flexDirection: 'column',
  gap: '3',
  overflow: 'hidden',
  padding: '3',
  position: 'relative',
});

const deadPlate = css({
  opacity: '[0.45]',
});

const header = css({
  alignItems: 'center',
  color: 'accent.rarity.normal',
  display: 'flex',
  fontFamily: 'mono',
  fontSize: '2xs',
  fontWeight: 'bold',
  justifyContent: 'space-between',
  letterSpacing: '[0.14em]',
});

const levelText = css({
  color: 'text.muted',
});

const portrait = css({
  display: 'flex',
  justifyContent: 'center',
});

const name = css({
  color: 'text.heading',
  fontFamily: 'display',
  fontSize: 'md',
  fontWeight: 'semibold',
  textAlign: 'center',
});

const defeatedOverlay = css({
  alignItems: 'center',
  color: 'text.muted',
  display: 'flex',
  fontFamily: 'display',
  fontSize: '2xs',
  fontWeight: 'bold',
  inset: '[0]',
  justifyContent: 'center',
  letterSpacing: '[0.3em]',
  pointerEvents: 'none',
  position: 'absolute',
});

interface EnemyUnitPlateProps {
  readonly enemy: FightUnit;
  readonly elapsed: number;
}

export function EnemyUnitPlate(props: Readonly<EnemyUnitPlateProps>) {
  return (
    <div className={cx(plate, !props.enemy.isAlive && deadPlate)}>
      <div className={header}>
        <span>{STUB_RARITY.toUpperCase()}</span>
        <span className={levelText}>LV {props.enemy.level}</span>
      </div>
      <div className={portrait}>
        <Sigil tint={STUB_RARITY} />
      </div>
      <div className={name}>{props.enemy.name}</div>
      <LifeReadout life={props.enemy.life} maxLife={props.enemy.maxLife} tint={STUB_RARITY} />
      <SwingBar
        attackSpeed={props.enemy.attackSpeed}
        elapsed={props.elapsed}
        isAlive={props.enemy.isAlive}
        label="ATTACK"
        lastAttackTime={props.enemy.lastAttackTime}
        tint={STUB_RARITY}
      />
      {props.enemy.isAlive ? null : <span className={defeatedOverlay}>DEFEATED</span>}
      <HitNumbers hits={props.enemy.hits} tint="dealt" />
    </div>
  );
}
