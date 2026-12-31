import { Button, Text } from '@vers/design-system';

interface StartFailureProps {
  readonly onRetry: () => void;
  readonly text: string | null;
}

export function StartFailure(props: Readonly<StartFailureProps>) {
  return (
    <>
      {props.text === null ? null : <Text>{props.text}</Text>}
      <Button data-testid="start-activity-retry" onClick={props.onRetry}>
        Couldn’t start this activity — retry
      </Button>
    </>
  );
}
