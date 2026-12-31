import { Heading } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';

const panel = css({
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderWidth: '[1px]',
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  padding: '5',
});

const header = css({
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '3',
  justifyContent: 'space-between',
});

interface Props {
  readonly title: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

export function Panel(props: Props) {
  return (
    <section aria-label={props.title} className={panel}>
      <div className={header}>
        <Heading className={css({ marginBottom: '0!' })} level={4}>
          {props.title}
        </Heading>
        {props.actions}
      </div>
      {props.children}
    </section>
  );
}
