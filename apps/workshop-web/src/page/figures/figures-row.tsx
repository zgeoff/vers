import { css } from '@vers/styled-system/css';
import type { CompareAnswer, Estimate } from '@vers/workshop-contract';
import { EstimateText } from './estimate-text';
import type { Figure } from './types';

const verdicts = {
  higher: '▲ Higher',
  lower: '▼ Lower',
  'no-clear-change': 'No clear change',
  'too-little-to-say': 'Too little to say',
} as const;

interface Props {
  readonly figure: Pick<Figure, 'digits' | 'unit'> & { readonly label: string };
  readonly live: Estimate;
  readonly draft: Estimate;
  readonly change: CompareAnswer['changes'][number] | undefined;
}

export function FiguresRow(props: Props) {
  const verdict = props.change?.verdict ?? 'no-clear-change';
  const isClear = verdict === 'higher' || verdict === 'lower';

  return (
    <tr>
      <th scope="row">{props.figure.label}</th>
      <td>
        <EstimateText estimate={props.live} figure={props.figure} />
      </td>
      <td>
        <EstimateText estimate={props.draft} figure={props.figure} />
      </td>
      <td>
        {props.change ? (
          <EstimateText estimate={props.change.difference} figure={props.figure} isDifference />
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
