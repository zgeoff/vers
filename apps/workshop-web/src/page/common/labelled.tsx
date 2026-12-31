import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';

const wrapper = css({ display: 'flex', flexDirection: 'column', gap: '1' });
const label = css({ color: 'text.muted', fontSize: 'xs' });

interface Props {
  readonly label: string;
  readonly children: ReactNode;
}

// The control names itself with aria-label, so this text is for the eye alone.
export function Labelled(props: Props) {
  return (
    <div className={wrapper}>
      <span aria-hidden className={label}>
        {props.label}
      </span>
      {props.children}
    </div>
  );
}
