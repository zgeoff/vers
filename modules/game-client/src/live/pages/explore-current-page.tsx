import { Spinner, Text } from '@vers/design-system';
import type { ShownAvatar } from '@vers/device-contract';
import type { WorldMapNode } from '@vers/worldmap';
import { useEffect, useRef, useState } from 'react';
import { useAddress } from '../../address/use-address';
import { pickCurrentRun } from '../../device/pick-current-run';
import { useContent } from '../../device/reads/use-content';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { setEngagedNode } from '../../device/state/set-engaged-node';
import { usePlayStore } from '../../device/state/use-play-store';
import { useSelectedNode } from '../../map';
import { EndedRun } from '../fight/ended-run';
import { pickRunOutcome } from '../fight/pick-run-outcome';
import { formatRefusal } from '../run/format-refusal';
import { StartFailure } from '../run/start-failure';
import { useStartRun } from '../run/use-start-run';
import { LiveNodePanel } from './live-node-panel';

export function ExploreCurrentPage() {
  const node = useSelectedNode().node;
  const avatar = useSavedAvatar().data;
  const isContentRead = useContent().isFetched;
  const choice = usePlayStore((state) => state.choice);
  const isCatchingUp = usePlayStore((state) => state.status?.doing.kind === 'catching-up');

  if (choice !== 'waiting' && choice !== 'chosen') {
    return <Text>{formatRefusal(choice) ?? 'This avatar can’t play here yet.'}</Text>;
  }

  if (!avatar || node === null || !isContentRead || choice === 'waiting' || isCatchingUp) {
    return <Spinner />;
  }

  // a different node is a different visit, with a start of its own
  return <NodeVisit key={node.id} avatar={avatar} node={node} />;
}

interface NodeVisitProps {
  readonly avatar: ShownAvatar;
  readonly node: WorldMapNode;
}

// Opening a node starts a run on it, over any other, and takes the player to the fight once. Coming
// back shows what the run has given so far.
function NodeVisit(props: Readonly<NodeVisitProps>) {
  const avatar = props.avatar;
  const node = props.node;
  const address = useAddress();
  const watched = usePlayStore((state) => state.watched);
  const engagedNodeID = usePlayStore((state) => state.engagedNodeID);
  const isLive = pickCurrentRun(avatar)?.nodeID === node.id;
  const [hasBeenLive, setHasBeenLive] = useState(isLive);
  const hasSentStart = useRef(false);
  const startRun = useStartRun(avatar);
  const isStarting = startRun.isStarting;
  const outcome = pickRunOutcome(avatar, watched);

  if (isLive && !hasBeenLive) {
    setHasBeenLive(true);
  }

  useEffect(() => {
    if (!hasBeenLive && !hasSentStart.current) {
      hasSentStart.current = true;

      startRun.start(node.id);
    }
  }, [hasBeenLive, node.id, startRun]);

  useEffect(() => {
    if (isLive && !isStarting && engagedNodeID !== node.id) {
      setEngagedNode(node.id);

      // a step back from the fight leads to the map, for this page would start the node again
      address.replace('/activity');
    }
  }, [address, engagedNodeID, isLive, isStarting, node.id]);

  if (startRun.failure) {
    return (
      <StartFailure
        onRetry={() => {
          startRun.start(node.id);
        }}
        text={startRun.failure.text}
      />
    );
  }

  if (isLive) {
    return <LiveNodePanel avatar={avatar} node={node} />;
  }

  if (outcome?.nodeID !== node.id || isStarting || !(hasBeenLive || startRun.hasTried)) {
    return <Spinner />;
  }

  return (
    <EndedRun
      avatar={avatar}
      onBackToMap={() => {
        address.replace('/explore');
      }}
      onRetry={() => {
        startRun.start(node.id);
      }}
      outcome={outcome}
    />
  );
}
