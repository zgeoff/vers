import { useMutation } from '@tanstack/react-query';
import type { ShownAvatar } from '@vers/device-contract';
import type { WorldMapNode } from '@vers/worldmap';
import { NodeCodex } from '../../codex';
import { useGameParts } from '../../device/use-game-parts';
import { AutoRetryField, WaitAtBreakField } from '../../explore';
import { LiveNodeRewards } from '../rewards/live-node-rewards';

interface LiveNodePanelProps {
  readonly avatar: ShownAvatar;
  readonly node: Pick<WorldMapNode, 'difficulty' | 'id'>;
}

export function LiveNodePanel(props: Readonly<LiveNodePanelProps>) {
  const device = useGameParts().device;
  const isChecked = props.avatar.play.plan?.afterDefeat === 'retry';

  const change = useMutation({
    networkMode: 'always',
    mutationFn: (afterDefeat: 'retry' | 'stop') => device.setAfterDefeat({ afterDefeat }),
  });

  const isWaiting = props.avatar.play.plan?.atBreak === 'wait';

  const changeBreak = useMutation({
    networkMode: 'always',
    mutationFn: (atBreak: 'go-on' | 'wait') => device.setAtBreak({ atBreak }),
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
      <WaitAtBreakField
        isChecked={isWaiting}
        onToggle={() => {
          const next = isWaiting ? 'go-on' : 'wait';

          changeBreak.mutate(next);
        }}
      />
      <LiveNodeRewards avatar={props.avatar} nodeID={props.node.id} />
      <NodeCodex difficulty={props.node.difficulty} />
    </>
  );
}
