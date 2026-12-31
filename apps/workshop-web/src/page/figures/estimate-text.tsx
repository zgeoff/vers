import { css } from '@vers/styled-system/css';
import type { Estimate } from '@vers/workshop-contract';
import { formatAmount } from './format-amount';
import type { Figure } from './types';

const number = css({ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' });
const margin = css({ color: 'text.muted', fontSize: 'xs' });

interface Props {
  readonly estimate: Estimate;
  readonly figure: Pick<Figure, 'digits' | 'unit'>;
  readonly isDifference?: boolean;
}

export function EstimateText(props: Props) {
  const estimate = props.estimate;

  if (estimate.value === null) {
    return (
      <span className={margin} title={estimate.reason}>
        –
      </span>
    );
  }

  const amount = formatAmount(estimate.value, props.figure);

  return (
    <span className={number}>
      {props.isDifference === true && estimate.value > 0 ? `+${amount}` : amount}{' '}
      <span className={margin}>± {formatAmount(estimate.margin, props.figure)}</span>
    </span>
  );
}
