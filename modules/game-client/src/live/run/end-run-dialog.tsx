import { Button, Dialog, Text } from '@vers/design-system';
import { formatDuration } from '../away/format-duration';

interface EndRunDialogProps {
  // the time away that isn't played yet
  readonly leftMs: number;
  readonly onCancel: () => void;
  readonly onEndRun: () => void;
}

// Asked before a run ends in the middle of a catch-up, which can't be undone. The catch-up goes on
// behind the question.
export function EndRunDialog(props: Readonly<EndRunDialogProps>) {
  return (
    <Dialog
      closeLabel="Keep playing"
      onOpenChange={(open) => {
        if (!open) {
          props.onCancel();
        }
      }}
      open
      title="End this run?"
    >
      <Text>
        Your avatar is still playing the time that you were away. End the run now, and it stops
        after this fight. The rest of the {formatDuration(props.leftMs)} left won’t be played.
      </Text>
      <Button onClick={props.onEndRun} type="button" variant="secondary">
        End run
      </Button>
    </Dialog>
  );
}
