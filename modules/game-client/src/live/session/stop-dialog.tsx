import { Dialog, Text } from '@vers/design-system';
import { setClosedStop } from '../../device/state/set-closed-stop';

interface StopDialogProps {
  readonly reason: 'cannot-save' | 'step-differs';
}

// a run that the device can't go on with, told once over whatever the player looks at
export function StopDialog(props: Readonly<StopDialogProps>) {
  const isUnsaved = props.reason === 'cannot-save';

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          setClosedStop();
        }
      }}
      open
      title={isUnsaved ? 'This device could not save' : 'This fight can’t go on'}
    >
      <Text>
        {isUnsaved
          ? 'The run stopped at the last save it could keep. Free up storage on this device, then open the game again to continue. If this repeats, this device cannot keep the game’s progress.'
          : 'The run stopped because its saved part doesn’t play back the same, which is a fault in the game. Every fight before it is kept. Start another one from the map to go on.'}
      </Text>
    </Dialog>
  );
}
