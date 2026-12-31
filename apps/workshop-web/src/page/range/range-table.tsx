import { css } from '@vers/styled-system/css';
import type { Series } from '../figures/collect-series';
import { EstimateText } from '../figures/estimate-text';

const table = css({
  borderCollapse: 'collapse',
  fontSize: 'sm',
  width: 'full',
  '& th, & td': { paddingX: '2', paddingY: '1', textAlign: 'right' },
  '& td': { whiteSpace: 'nowrap' },
  '& th': { color: 'text.muted', fontSize: 'xs', fontWeight: 'medium' },
});

const use = css({ cursor: '[pointer]', textDecoration: 'underline' });

interface Props {
  readonly values: ReadonlyArray<number>;
  readonly series: ReadonlyArray<Series>;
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
            {props.series.map((series) => (
              <th key={series.key} scope="col">
                {series.label}
              </th>
            ))}
            <th aria-label="Use a value" scope="col" />
          </tr>
        </thead>
        <tbody>
          {props.values.map((value, place) => (
            <tr key={value}>
              <th scope="row">{value.toLocaleString('en')}</th>
              {props.series.map((series) => {
                const estimate = series.estimates[place];

                return (
                  <td key={series.key}>
                    {estimate && <EstimateText estimate={estimate} figure={series} />}
                  </td>
                );
              })}
              <td>
                {value === props.current ? (
                  <span className={css({ color: 'text.muted' })}>In use</span>
                ) : (
                  <button
                    aria-label={`Use ${value}`}
                    className={use}
                    onClick={() => {
                      props.onUse(value);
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
