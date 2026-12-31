import { ResourceBar } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { FighterAt } from './read-fight-at';

interface Props {
  readonly fighter: FighterAt;
  readonly tint: 'self' | 'unique';
}

export function FighterBar(props: Props) {
  const life = props.fighter.life;
  const maxLife = props.fighter.maxLife;

  // a fighter that nothing hurts keeps a full bar, because the fight never says how much life it has
  const isKnown = life !== null && maxLife !== null;

  return (
    <div className={css({ opacity: life === 0 ? '[0.45]' : '1' })}>
      <ResourceBar
        label={props.fighter.name}
        max={isKnown ? maxLife : 1}
        tint={props.tint}
        value={isKnown ? life : 1}
        valueLabel={isKnown ? `${formatLife(life)} / ${formatLife(maxLife)}` : 'unhurt'}
      />
    </div>
  );
}

function formatLife(life: number) {
  return life.toLocaleString('en', { maximumFractionDigits: 1 });
}
