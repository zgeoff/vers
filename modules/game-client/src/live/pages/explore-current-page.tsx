import { Spinner, Text } from '@vers/design-system';
import type { ShownAvatar } from '@vers/device-contract';
import type { WorldMapNode } from '@vers/worldmap';
import { useEffect, useRef, useState } from 'react';
import { useAddress } from '../../address/use-address';
import { pickCurrentRun } from '../../device/pick-current-run';
import { useContent } from '../../device/reads/use-content';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { setAskedRun } from '../../device/state/set-asked-run';
import { setEngagedNode } from '../../device/state/set-engaged-node';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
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

  if (!avatar || node === null || !isContentRead || choice === 'waiting') {
    return <Spinner />;
  }

  if (isCatchingUp) {
    return pickCurrentRun(avatar)?.nodeID === node.id ? (
      <LiveNodePanel avatar={avatar} node={node} />
    ) : (
      <Text>Your fight starts here once your avatar has caught up.</Text>
    );
  }

  // a different node is a different visit, with a start of its own
  return <NodeVisit key={node.id} avatar={avatar} node={node} />;
}

interface NodeVisitProps {
  readonly avatar: ShownAvatar;
  readonly node: WorldMapNode;
}

// A player who asks for a kind of fight on the node gets a run of it, over any other, and is taken to
// the fight once. Coming back shows what the run has given so far, and starts nothing.
function NodeVisit(props: Readonly<NodeVisitProps>) {
  const avatar = props.avatar;
  const node = props.node;
  const address = useAddress();
  const parts = useGameParts();
  const source = parts.address;
  const recordEvent = parts.recordEvent;
  const watched = usePlayStore((state) => state.watched);
  const engagedNodeID = usePlayStore((state) => state.engagedNodeID);
  const lastAsked = usePlayStore((state) => state.askedRun);
  const asked = lastAsked?.nodeID === node.id ? lastAsked : null;
  const isAsked = asked !== null;
  const run = pickCurrentRun(avatar);

  // a run of the other kind on this node gives way to the one that was asked for
  const isLive = run?.nodeID === node.id && (asked === null || asked.activityID === run.activityID);
  const [hasBeenLive, setHasBeenLive] = useState(isLive);
  const hasSentStart = useRef(false);
  const hasTold = useRef(false);
  const startRun = useStartRun(avatar);
  const isStarting = startRun.isStarting;
  const failure = startRun.failure;
  const hasFailed = failure !== null;
  const lastOutcome = pickRunOutcome(avatar, watched);
  const outcome = lastOutcome?.nodeID === node.id ? lastOutcome : null;
  const hasBegun = hasBeenLive || startRun.hasTried;
  const hasNothing = !isAsked && !hasBegun && !isLive && outcome === null;

  if (isLive && !hasBeenLive) {
    setHasBeenLive(true);
  }

  useEffect(() => {
    if (isAsked && !hasTold.current) {
      hasTold.current = true;

      recordEvent({ name: 'node_explored', properties: { nodeID: node.id } });
    }
  }, [isAsked, node.id, recordEvent]);

  useEffect(() => {
    if (asked && hasBegun) {
      setAskedRun(null);
    } else if (asked && !hasSentStart.current) {
      hasSentStart.current = true;

      startRun.start(asked);
    }
  }, [asked, hasBegun, startRun]);

  useEffect(() => {
    // this screen still shows for a moment after the player has gone to another one
    if (hasNothing && source.read() === '/explore/current') {
      address.replace('/explore');
    }
  }, [address, hasNothing, source]);

  useEffect(() => {
    const isHere = source.read() === '/explore/current';

    // the run that a refused start left in place isn't the one that the player asked for
    if (isHere && isLive && !isStarting && !hasFailed && engagedNodeID !== node.id) {
      setEngagedNode(node.id);

      // a step back from the fight leads here, to what the run has given and the choice after a defeat
      address.open('/activity');
    }
  }, [address, engagedNodeID, hasFailed, isLive, isStarting, node.id, source]);

  if (failure) {
    return (
      <StartFailure
        onRetry={() => {
          startRun.start(failure.run);
        }}
        text={failure.text}
      />
    );
  }

  if (isLive && !isStarting) {
    return <LiveNodePanel avatar={avatar} node={node} />;
  }

  // a fight that was asked for shows no outcome of the one before it
  if (outcome === null || isStarting || (isAsked && !hasBegun)) {
    return <Spinner />;
  }

  return (
    <EndedRun
      avatar={avatar}
      onBackToMap={() => {
        address.replace('/explore');
      }}
      onRetry={() => {
        startRun.start(outcome);
      }}
      outcome={outcome}
    />
  );
}
