import { StatusPill } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { FightUnit } from './types';

// as high as one pill, so the plate keeps its size when an effect starts or ends
const row = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '1',
  minHeight: '[20px]',
});

export function EffectPills(props: Readonly<Pick<FightUnit, 'effects'>>) {
  return (
    <div className={row}>
      {props.effects.map((effect) => (
        <StatusPill key={effect.id} kind={effect.kind} name={effect.title} />
      ))}
    </div>
  );
}
