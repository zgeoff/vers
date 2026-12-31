import { css } from '@vers/styled-system/css';
import type { Content } from '@vers/workshop-contract';
import { Note } from '../common/note';
import { collectChanges } from './collect-changes';

const list = css({ display: 'flex', flexDirection: 'column', fontSize: 'sm', gap: '1' });
const amount = css({ color: 'text.emphasis', fontVariantNumeric: 'tabular-nums' });

interface Props {
  readonly live: Content;
  readonly draft: Content;
}

export function ChangesList(props: Props) {
  const changes = collectChanges(props.live, props.draft);

  if (changes.length === 0) {
    return <Note>No number changes, but something else does, such as a name.</Note>;
  }

  return (
    <ul aria-label="Numbers that change" className={list}>
      {changes.map((change) => (
        <li key={change.path}>
          {change.name}:{' '}
          <span className={amount}>
            {formatSide(change.live)} → {formatSide(change.draft)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function formatSide(value: number | null) {
  return value === null ? 'none' : value.toLocaleString('en');
}
