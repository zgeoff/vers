import { Button, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';

// clear of the sheet's close button
const line = css({
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '4',
  paddingLeft: '6',
  paddingRight: '16',
  paddingTop: '4',
});

interface SessionLineProps {
  readonly action: string;
  readonly failure?: string | null;
  readonly onAct: () => void;
  readonly text: string;
}

// one line above a screen, with the one thing that the player can do about it
export function SessionLine(props: Readonly<SessionLineProps>) {
  return (
    <div className={line}>
      <Text>{props.text}</Text>
      <Button onClick={props.onAct}>{props.action}</Button>
      {typeof props.failure === 'string' && <Text role="alert">{props.failure}</Text>}
    </div>
  );
}
