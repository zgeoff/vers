import { Button, Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';

const page = css({
  alignItems: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  justifyContent: 'center',
  minHeight: '[100vh]',
  padding: '6',
  textAlign: 'center',
});

interface CentredMessageProps {
  readonly action: string;

  // where else the player can go
  readonly children?: ReactNode;
  readonly failure?: string | null;

  // the last press is still at work
  readonly isBusy?: boolean;
  readonly onAct: () => void;
  readonly text: string;
  readonly title: string;
}

// a page with one thing to say and one thing to do, in place of the whole game
export function CentredMessage(props: Readonly<CentredMessageProps>) {
  return (
    <main className={page}>
      <Heading level={1}>{props.title}</Heading>
      <Text>{props.text}</Text>
      <Button disabled={props.isBusy === true} onClick={props.onAct}>
        {props.action}
      </Button>
      {typeof props.failure === 'string' && <Text role="alert">{props.failure}</Text>}
      {props.children}
    </main>
  );
}
