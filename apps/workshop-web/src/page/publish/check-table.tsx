import { css } from '@vers/styled-system/css';
import type { CheckAnswer, Figures } from '@vers/workshop-contract';
import { formatPlace } from '../common/format-place';
import { table } from '../common/table';
import { EstimateText } from '../figures/estimate-text';

const wins = { unit: '%', digits: 1 } as const;

interface Props {
  readonly places: CheckAnswer['places'];
}

export function CheckTable(props: Props) {
  return (
    <div className={css({ overflowX: 'auto' })}>
      <table aria-label="Fights won in each place" className={table}>
        <thead>
          <tr>
            <th scope="col">Fights won</th>
            <th scope="col">Live</th>
            <th scope="col">Draft</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {props.places.map((place) => (
            <tr key={formatPlace(place.where)}>
              <th scope="row">{formatPlace(place.where)}</th>
              <td>
                <Wins figures={place.live} />
              </td>
              <td>
                <Wins figures={place.checked} />
              </td>
              <td>
                {place.wonChange ? (
                  <EstimateText estimate={place.wonChange} figure={wins} isDifference />
                ) : (
                  '–'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface WinsProps {
  readonly figures: Figures | null;
}

function Wins(props: WinsProps) {
  return props.figures ? <EstimateText estimate={props.figures.wonPercent} figure={wins} /> : '–';
}
