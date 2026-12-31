import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';

interface Props {
  readonly children: ReactNode;
}

export function Note(props: Props) {
  return <p className={css({ color: 'text.muted', fontSize: 'sm' })}>{props.children}</p>;
}
