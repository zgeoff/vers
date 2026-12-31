import type { UseQueryResult } from '@tanstack/react-query';
import type { CompareAnswer } from '@vers/workshop-contract';
import { Note } from '../common/note';
import { Panel } from '../common/panel';
import { Problems } from '../common/problems';
import { table } from '../common/table';
import { collectSeries } from './collect-series';
import { FiguresRow } from './figures-row';

interface Props {
  readonly compared: UseQueryResult<CompareAnswer>;
  readonly isChanged: boolean;
}

export function FiguresPanel(props: Props) {
  const answer = props.compared.data;

  return (
    <Panel title="What the numbers do">
      <Problems error={props.compared.error} />
      {!answer && !props.compared.error && <Note>Playing the fights…</Note>}
      {answer && (
        <>
          <table aria-busy={props.compared.isFetching} className={table}>
            <thead>
              <tr>
                <th scope="col">Figure</th>
                <th scope="col">Live</th>
                <th scope="col">Draft</th>
                <th scope="col">Change</th>
                <th scope="col">Verdict</th>
              </tr>
            </thead>
            <tbody>
              {collectSeries([answer.first, answer.second]).map((series) => (
                <FiguresRow
                  key={series.key}
                  change={answer.changes.find((entry) => entry.figure === series.key)}
                  series={series}
                />
              ))}
            </tbody>
          </table>
          <Note>
            {props.isChanged
              ? 'Each value has its 95% margin. Time and life compare the fights that both sides won.'
              : 'The draft holds the live numbers. Change one to see what it does.'}
          </Note>
        </>
      )}
    </Panel>
  );
}
