import { Button, Dialog } from '@vers/design-system';
import { Note } from './note';

interface Props {
  readonly title: string;
  readonly text: string;
  readonly action: string;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

export function ConfirmDialog(props: Props) {
  return (
    <Dialog
      closeLabel="Cancel"
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          props.onClose();
        }
      }}
      open
      title={props.title}
    >
      <Note>{props.text}</Note>
      <Button
        onClick={() => {
          props.onConfirm();
          props.onClose();
        }}
        type="button"
      >
        {props.action}
      </Button>
    </Dialog>
  );
}
