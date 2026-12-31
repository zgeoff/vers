import { css } from '@vers/styled-system/css';
import type { ExplainAnswer } from '@vers/workshop-contract';
import { formatMoment } from './format-moment';

const SHOWN = 10;

const list = css({
  color: 'text.muted',
  display: 'flex',
  flexDirection: 'column',
  fontFamily: 'mono',
  fontSize: 'xs',
  gap: '1',
  // room for every line, so the page keeps still while the fight plays
  minHeight: '[210px]',
});

interface Props {
  readonly moments: ExplainAnswer['moments'];
  readonly count: number;
}

// The last few moments, newest first.
export function MomentsList(props: Props) {
  const shown = props.moments
    .map((moment, place) => ({ moment, place }))
    .slice(Math.max(0, props.count - SHOWN), props.count)
    .toReversed();

  return (
    <ol aria-label="What just happened" className={list}>
      {shown.map((entry) => (
        <li
          key={entry.place}
          className={entry === shown[0] ? css({ color: 'text.heading' }) : undefined}
        >
          {entry.moment.atSeconds.toFixed(2)} s · {formatMoment(entry.moment)}
        </li>
      ))}
    </ol>
  );
}
