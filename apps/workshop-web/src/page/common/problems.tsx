import { css } from '@vers/styled-system/css';
import { readProblems } from './read-problems';

const list = css({
  borderColor: 'border.danger',
  borderWidth: '[1px]',
  color: 'text.danger',
  display: 'flex',
  flexDirection: 'column',
  fontSize: 'sm',
  gap: '1',
  padding: '3',
});

interface Props {
  readonly error: Error | null;
}

export function Problems(props: Props) {
  if (!props.error) {
    return null;
  }

  return (
    <ul className={list} role="alert">
      {readProblems(props.error).map((problem) => (
        <li key={problem}>{problem}</li>
      ))}
    </ul>
  );
}
