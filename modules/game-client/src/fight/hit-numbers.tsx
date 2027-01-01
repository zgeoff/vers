import { css, cx } from '@vers/styled-system/css';
import type { FightHit } from './types';

const layer = css({
  inset: '[0]',
  overflow: 'hidden',
  pointerEvents: 'none',
  position: 'absolute',
});

const number = css({
  _motionReduce: { animationName: '[fadeOut]' },
  animationDuration: '[900ms]',
  animationFillMode: 'forwards',
  animationName: '[floatUp]',
  animationTimingFunction: 'out',
  fontFamily: 'mono',
  fontWeight: 'bold',
  position: 'absolute',
  top: '[35%]',
});

const normal = css({ fontSize: 'lg' });
const small = css({ fontSize: '2xs' });
const taken = css({ color: 'accent.enemy' });
const dealt = css({ color: 'text.heading' });

// hits that land together sit side by side
const LANES = ['42%', '58%', '26%', '74%'];

interface HitNumbersProps {
  readonly hits: ReadonlyArray<FightHit>;
  readonly tint: 'dealt' | 'taken';
}

export function HitNumbers(props: Readonly<HitNumbersProps>) {
  const color = props.tint === 'taken' ? taken : dealt;

  return (
    <div aria-hidden="true" className={layer}>
      {props.hits.map((hit) => (
        <span
          className={cx(number, !hit.isSmall && normal, hit.isSmall && small, color)}
          key={hit.id}
          style={{ left: LANES[hit.lane % LANES.length] }}
        >
          {Math.max(1, Math.round(hit.amount))}
        </span>
      ))}
    </div>
  );
}
