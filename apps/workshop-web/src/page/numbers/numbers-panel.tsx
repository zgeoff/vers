import { css } from '@vers/styled-system/css';
import type { Content } from '@vers/workshop-contract';
import { collectNumbers } from '@vers/workshop/numbers';
import { useState } from 'react';
import { control } from '../common/control';
import { Note } from '../common/note';
import { Panel } from '../common/panel';
import { groupNumbers } from './group-numbers';
import type { NumberGroup } from './group-numbers';
import { NumberLine } from './number-line';

const summary = css({
  color: 'text.heading',
  cursor: '[pointer]',
  fontSize: 'sm',
  fontWeight: 'semibold',
  paddingY: '2',
});

const changedOnly = css({ alignItems: 'center', display: 'flex', fontSize: 'sm', gap: '2' });
const group = css({ borderColor: 'border', borderTopWidth: '[1px]' });

interface Props {
  readonly content: Content;
  readonly live: Content;
}

export function NumbersPanel(props: Props) {
  const [text, setText] = useState('');
  const [isChangedOnly, setIsChangedOnly] = useState(false);

  const groups = groupNumbers(collectNumbers(props.content), collectNumbers(props.live), {
    text,
    isChangedOnly,
  });

  const isFiltered = text !== '' || isChangedOnly;

  return (
    <Panel title="Numbers">
      <input
        aria-label="Find a number"
        className={control}
        onChange={(event) => {
          setText(event.currentTarget.value);
        }}
        placeholder="Find a number, such as wolf life"
        type="search"
        value={text}
      />
      <label className={changedOnly}>
        <input
          checked={isChangedOnly}
          onChange={(event) => {
            setIsChangedOnly(event.currentTarget.checked);
          }}
          type="checkbox"
        />
        Show only what differs from live
      </label>
      {groups.length === 0 && <Note>No number matches.</Note>}
      <div>
        {groups.map((entry) => (
          <details
            key={`${entry.name} ${isFiltered}`}
            className={group}
            open={isFiltered || isOpenAtFirst(entry)}
          >
            <summary className={summary}>{entry.name}</summary>
            <div className={css({ paddingBottom: '3' })}>
              {entry.rows.map((row) => (
                <NumberLine key={row.path} group={entry.name} row={row} />
              ))}
            </div>
          </details>
        ))}
      </div>
    </Panel>
  );
}

// the enemies and how many come decide most fights
function isOpenAtFirst(entry: NumberGroup) {
  return entry.rows.some(
    (row) =>
      row.path.startsWith('encounter.archetypes.') ||
      row.path.startsWith('encounter.tuning.') ||
      row.path.startsWith('activities.'),
  );
}
