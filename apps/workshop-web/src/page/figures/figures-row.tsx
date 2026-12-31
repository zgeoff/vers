import { css } from '@vers/styled-system/css';
import type { CompareAnswer } from '@vers/workshop-contract';
import type { Series } from './collect-series';
import { EstimateText } from './estimate-text';

const verdicts = {
  higher: '▲ Higher',
  lower: '▼ Lower',
  'no-clear-change': 'No clear change',
  'too-little-to-say': 'Too little to say',
} as const;

interface Props {
  // holds the live answer, then the draft's
  readonly series: Series;
  readonly change: CompareAnswer['changes'][number] | undefined;
}

export function FiguresRow(props: Props) {
  const series = props.series;
  const verdict = props.change?.verdict ?? 'no-clear-change';
  const isClear = verdict === 'higher' || verdict === 'lower';

  return (
    <tr>
      <th scope="row">{series.label}</th>
      {series.estimates.map((estimate, side) => (
        <td key={side === 0 ? 'live' : 'draft'}>
          <EstimateText estimate={estimate} figure={series} />
        </td>
      ))}
      <td>
        {props.change ? (
          <EstimateText estimate={props.change.difference} figure={series} isDifference />
        ) : (
          '–'
        )}
      </td>
      <td
        className={css({
          color: isClear ? 'text.heading' : 'text.muted',
          whiteSpace: 'nowrap',
        })}
      >
        {verdicts[verdict]}
      </td>
    </tr>
  );
}
