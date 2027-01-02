import { useMutation } from '@tanstack/react-query';
import type { ShownAvatar } from '@vers/device-contract';
import type { WorldMapNode } from '@vers/worldmap';
import { NodeCodex } from '../../codex';
import { useGameParts } from '../../device/use-game-parts';
import { AutoRetryField, SelectedNodeInfo } from '../../explore';
import { LiveNodeRewards } from '../rewards/live-node-rewards';
import { LiveWaitField } from '../run/live-wait-field';

interface LiveNodePanelProps {
  readonly avatar: ShownAvatar;
  readonly node: Pick<WorldMapNode, 'difficulty' | 'id'>;
}

// the run on the node that the player picked, in the card that the map shows for it
export function LiveNodePanel(props: Readonly<LiveNodePanelProps>) {
  const device = useGameParts().device;
  const isChecked = props.avatar.play.plan?.afterDefeat === 'retry';

  const change = useMutation({
    networkMode: 'always',
    mutationFn: (afterDefeat: 'retry' | 'stop') => device.setAfterDefeat({ afterDefeat }),
  });

  return (
    <SelectedNodeInfo>
      <NodeCodex difficulty={props.node.difficulty} />
      <AutoRetryField
        isChecked={isChecked}
        onToggle={() => {
          const next = isChecked ? 'stop' : 'retry';

          change.mutate(next);
        }}
      />
      <LiveWaitField isWaiting={props.avatar.play.plan?.atBreak === 'wait'} />
      <LiveNodeRewards avatar={props.avatar} nodeID={props.node.id} />
    </SelectedNodeInfo>
  );
}
