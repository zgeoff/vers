import { ResourceBar, Sigil } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { EffectPills } from './effect-pills';
import { HitNumbers } from './hit-numbers';
import { LifeReadout } from './life-readout';
import { SwingBar } from './swing-bar';
import type { FightUnit } from './types';

const ABILITY_SLOTS = [0, 1, 2, 3, 4, 5];

const plate = css({
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: '[6px]',
  borderWidth: '[1px]',
  display: 'flex',
  flexDirection: 'column',
  gap: '3',
  padding: '4',
  position: 'relative',
});

const identity = css({
  alignItems: 'center',
  display: 'flex',
  gap: '3',
});

const nameText = css({
  color: 'text.heading',
  fontFamily: 'display',
  fontSize: 'lg',
  fontWeight: 'semibold',
});

const levelBadge = css({
  borderColor: 'accent.self',
  borderRadius: '[4px]',
  borderWidth: '[1px]',
  color: 'accent.self',
  fontFamily: 'mono',
  fontSize: '2xs',
  fontWeight: 'bold',
  marginLeft: 'auto',
  paddingX: '2',
  paddingY: '1',
});

const abilityRow = css({
  display: 'flex',
  gap: '2',
});

const abilitySlot = css({
  aspectRatio: '[1]',
  backgroundColor: 'bg.panelElevated',
  borderColor: 'border',
  borderRadius: '[8px]',
  borderWidth: '[1px]',
  flex: '1',
  maxWidth: '[40px]',
});

interface AvatarUnitPlateProps {
  readonly avatar: FightUnit;
  readonly elapsed: number;
}

export function AvatarUnitPlate(props: Readonly<AvatarUnitPlateProps>) {
  return (
    <div className={plate}>
      <div className={identity}>
        <Sigil size={48} tint="self" />
        <div className={nameText}>{props.avatar.name}</div>
        <span className={levelBadge}>LV {props.avatar.level}</span>
      </div>

      <LifeReadout life={props.avatar.life} maxLife={props.avatar.maxLife} tint="self" />

      {/* no fight has a second resource yet, so its track stays empty */}
      <ResourceBar max={1} size="sm" tint="aether" value={0} />

      <SwingBar
        attackSpeed={props.avatar.attackSpeed}
        elapsed={props.elapsed}
        isAlive={props.avatar.isAlive}
        label={props.avatar.attackName.toUpperCase()}
        lastAttackTime={props.avatar.lastAttackTime}
        tint="self"
      />

      <EffectPills effects={props.avatar.effects} />

      <div className={abilityRow}>
        {ABILITY_SLOTS.map((slot) => (
          <div className={abilitySlot} key={slot} />
        ))}
      </div>

      <HitNumbers hits={props.avatar.hits} tint="taken" />
    </div>
  );
}
