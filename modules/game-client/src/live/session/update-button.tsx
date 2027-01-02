import { Button, Text } from '@vers/design-system';
import { useUpdate } from './use-update';

// the update inside a dialog that says why it needs one, because the dialog covers the line above the
// screen
export function UpdateButton() {
  const update = useUpdate();

  return (
    <>
      {update.progress !== null && <output>{update.progress}</output>}
      {update.failure !== null && <Text role="alert">{update.failure}</Text>}
      <Button
        disabled={update.isOpening}
        onClick={() => {
          update.open();
        }}
        type="button"
      >
        {update.action}
      </Button>
    </>
  );
}
