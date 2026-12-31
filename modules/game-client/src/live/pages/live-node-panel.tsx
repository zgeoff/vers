import { useMutation } from '@tanstack/react-query';
import { Text } from '@vers/design-system';
import type { ShownAvatar } from '@vers/device-contract';
import type { WorldMapNode } from '@vers/worldmap';
import { NodeCodex } from '../../codex';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { AutoRetryField } from '../../explore';
import { LiveNodeRewards } from '../rewards/live-node-rewards';

interface LiveNodePanelProps {
  readonly avatar: ShownAvatar;
  readonly node: Pick<WorldMapNode, 'difficulty' | 'id'>;
}

export function LiveNodePanel(props: Readonly<LiveNodePanelProps>) {
  const device = useGameParts().device;
  const doing = usePlayStore((state) => state.status?.doing);
  const isChecked = props.avatar.play.plan?.afterDefeat === 'retry';

  const change = useMutation({
    networkMode: 'always',
    mutationFn: (afterDefeat: 'retry' | 'stop') => device.setAfterDefeat({ afterDefeat }),
  });

  return (
    <>
      <AutoRetryField
        isChecked={isChecked}
        onToggle={() => {
          const next = isChecked ? 'stop' : 'retry';

          change.mutate(next);
        }}
      />
      {doing?.kind === 'stopped' && doing.reason === 'no-time-left' && (
        <Text>Progress is paused — reconnect to continue.</Text>
      )}
      <LiveNodeRewards avatar={props.avatar} nodeID={props.node.id} />
      <NodeCodex difficulty={props.node.difficulty} />
    </>
  );
}
