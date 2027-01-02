import { useMutation } from '@tanstack/react-query';
import { useGameParts } from '../../device/use-game-parts';
import { WaitAtBreakField } from '../../explore';

interface LiveWaitFieldProps {
  // whether the runs of this avatar wait between stages now
  readonly isWaiting: boolean;
}

// A run that waits goes on by itself once the player takes the tick away.
export function LiveWaitField(props: Readonly<LiveWaitFieldProps>) {
  const device = useGameParts().device;

  const change = useMutation({
    networkMode: 'always',
    mutationFn: (atBreak: 'go-on' | 'wait') => device.setAtBreak({ atBreak }),
  });

  return (
    <WaitAtBreakField
      isChecked={props.isWaiting}
      onToggle={() => {
        const next = props.isWaiting ? 'go-on' : 'wait';

        change.mutate(next);
      }}
    />
  );
}
