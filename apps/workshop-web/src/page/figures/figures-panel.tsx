import type { UseQueryResult } from '@tanstack/react-query';
import type { CompareAnswer, Estimate } from '@vers/workshop-contract';
import { Note } from '../common/note';
import { Panel } from '../common/panel';
import { Problems } from '../common/problems';
import { table } from '../common/table';
import { figures } from './constants';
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
              {figures.map((figure) => (
                <FiguresRow
                  key={figure.key}
                  change={answer.changes.find((entry) => entry.figure === figure.key)}
                  draft={answer.second[figure.key]}
                  figure={figure}
                  live={answer.first[figure.key]}
                />
              ))}
              {collectDamage(answer).map((line) => (
                <FiguresRow
                  key={line.label}
                  change={line.change}
                  draft={line.draft}
                  figure={{ label: line.label, unit: '', digits: 1 }}
                  live={line.live}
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

const missing: Estimate = { value: null, reason: 'No such damage' };

function collectDamage(answer: CompareAnswer) {
  return answer.second.damagePerFight.map((line) => {
    const by = line.by;
    const from = line.from;

    const live = answer.first.damagePerFight.find(
      (entry) => entry.by === by && entry.from === from,
    );

    return {
      label: `Damage a fight: ${by}, ${from}`,
      live: live?.points ?? missing,
      draft: line.points,
      change: answer.changes.find(
        (change) => change.figure === `damagePerFight${JSON.stringify([by, from])}`,
      ),
    };
  });
}
