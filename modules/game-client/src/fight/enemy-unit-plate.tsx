import { Sigil } from '@vers/design-system';
import { css, cx } from '@vers/styled-system/css';
import { EffectPills } from './effect-pills';
import { HitNumbers } from './hit-numbers';
import { LifeReadout } from './life-readout';
import { SwingBar } from './swing-bar';
import type { FightUnit } from './types';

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

// as high as the sigil, so the plate keeps its size when the enemy falls
const portrait = css({
  alignItems: 'center',
  display: 'flex',
  height: '[40px]',
  justifyContent: 'center',
});

const name = css({
  color: 'text.heading',
  fontFamily: 'display',
  fontSize: 'md',
  fontWeight: 'semibold',
  textAlign: 'center',
});

const defeatedText = css({
  color: 'text.muted',
  fontFamily: 'display',
  fontSize: '2xs',
  fontWeight: 'bold',
  letterSpacing: '[0.3em]',
});

interface EnemyUnitPlateProps {
  readonly enemy: FightUnit;
  readonly elapsed: number;
}

export function EnemyUnitPlate(props: Readonly<EnemyUnitPlateProps>) {
  return (
    <div className={cx(plate, !props.enemy.isAlive && deadPlate)}>
      <div className={header}>
        <EffectPills effects={props.enemy.effects} />
        <span className={levelText}>LV {props.enemy.level}</span>
      </div>
      <div className={portrait}>
        {props.enemy.isAlive ? (
          <Sigil size={40} tint="normal" />
        ) : (
          <span className={defeatedText}>DEFEATED</span>
        )}
      </div>
      <div className={name}>{props.enemy.name}</div>
      <LifeReadout life={props.enemy.life} maxLife={props.enemy.maxLife} tint="normal" />
      <SwingBar
        attackSpeed={props.enemy.attackSpeed}
        elapsed={props.elapsed}
        isAlive={props.enemy.isAlive}
        label={props.enemy.attackName.toUpperCase()}
        lastAttackTime={props.enemy.lastAttackTime}
        tint="normal"
      />
      <HitNumbers hits={props.enemy.hits} tint="dealt" />
    </div>
  );
}
