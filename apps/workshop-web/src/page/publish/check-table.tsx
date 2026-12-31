import { css } from '@vers/styled-system/css';
import type { CheckAnswer } from '@vers/workshop-contract';
import { formatPlace } from '../common/format-place';
import { table } from '../common/table';
import { figures } from '../figures/constants';
import { EstimateText } from '../figures/estimate-text';

const before = css({ color: 'text.muted', fontSize: 'xs' });

interface Props {
  readonly places: CheckAnswer['places'];
}

// Each cell holds the draft's figure over the live one.
export function CheckTable(props: Props) {
  return (
    <div className={css({ overflowX: 'auto' })}>
      <table aria-label="Figures in each place" className={table}>
        <thead>
          <tr>
            <th scope="col">Place</th>
            <th scope="col">Change in wins</th>
            {figures.map((figure) => (
              <th key={figure.key} scope="col">
                {figure.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.places.map((place) => (
            <tr key={formatPlace(place.where)}>
              <th scope="row">{formatPlace(place.where)}</th>
              <td>
                {place.wonChange ? (
                  <EstimateText estimate={place.wonChange} figure={figures[0]} isDifference />
                ) : (
                  '–'
                )}
              </td>
              {figures.map((figure) => (
                <td key={figure.key}>
                  {place.checked ? (
                    <EstimateText estimate={place.checked[figure.key]} figure={figure} />
                  ) : (
                    '–'
                  )}
                  <div className={before}>
                    live{' '}
                    {place.live ? (
                      <EstimateText estimate={place.live[figure.key]} figure={figure} />
                    ) : (
                      '–'
                    )}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
