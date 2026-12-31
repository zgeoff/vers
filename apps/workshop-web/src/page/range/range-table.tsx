import { css } from '@vers/styled-system/css';
import type { SweepAnswer } from '@vers/workshop-contract';
import { figures } from '../figures/constants';
import { EstimateText } from '../figures/estimate-text';

const table = css({
  borderCollapse: 'collapse',
  fontSize: 'sm',
  width: 'full',
  '& th, & td': { paddingX: '2', paddingY: '1', textAlign: 'right' },
  '& th': { color: 'text.muted', fontSize: 'xs', fontWeight: 'medium' },
});

const use = css({ cursor: '[pointer]', textDecoration: 'underline' });

interface Props {
  readonly points: SweepAnswer['points'];
  readonly current: number | null;
  readonly onUse: (value: number) => void;
}

export function RangeTable(props: Props) {
  return (
    <div className={css({ overflowX: 'auto' })}>
      <table aria-label="Figures at each value" className={table}>
        <thead>
          <tr>
            <th scope="col">Value</th>
            {figures.map((figure) => (
              <th key={figure.key} scope="col">
                {figure.label}
              </th>
            ))}
            <th aria-label="Use a value" scope="col" />
          </tr>
        </thead>
        <tbody>
          {props.points.map((point) => (
            <tr key={point.value}>
              <th scope="row">{point.value.toLocaleString('en')}</th>
              {figures.map((figure) => (
                <td key={figure.key}>
                  <EstimateText estimate={point.figures[figure.key]} figure={figure} />
                </td>
              ))}
              <td>
                {point.value === props.current ? (
                  <span className={css({ color: 'text.muted' })}>In use</span>
                ) : (
                  <button
                    aria-label={`Use ${point.value}`}
                    className={use}
                    onClick={() => {
                      props.onUse(point.value);
                    }}
                    type="button"
                  >
                    Use
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
