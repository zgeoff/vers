import { useQuery } from '@tanstack/react-query';
import { MAX_REVEAL_BATCH_NODES } from '@vers/contract-activity';
import type { WorkerClient } from '@vers/idle-client';
import { ignoreRejection } from '@zgeoff/std';
import { useEffect, useRef } from 'react';
import { buildActiveAvatarQueryOptions } from '../../lib/avatar/build-active-avatar-query-options';
import { sendIdleCacheNodeSeeds } from '../../lib/idle/send-idle-cache-node-seeds';
import { useIdleWorkerHandle } from '../../lib/idle/use-idle-worker-handle';
import { orpc } from '../../lib/rpc/orpc';

interface SessionRevealed {
  readonly avatarID: string | undefined;
  readonly nodeIDs: Set<string>;
}

export function useSeedPrefetch(revealedNodeIDs: ReadonlySet<string>): void {
  const avatarQuery = useQuery(buildActiveAvatarQueryOptions());
  const avatarID = avatarQuery.data?.id;
  const client = useIdleWorkerHandle().client;
  const sessionRef = useRef<SessionRevealed>({ avatarID: undefined, nodeIDs: new Set() });
  const controllerRef = useRef<AbortController>(new AbortController());

  // the abort lifecycle is keyed on the avatar and worker client alone: a growing frontier must let
  // a running batch finish caching its seeds. Declared before the reveal effect so its fresh
  // controller is in place when the reveal fires.
  useEffect(() => {
    const controller = new AbortController();

    controllerRef.current = controller;

    return () => {
      controller.abort();
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- an avatar or client change aborts the running batch
  }, [avatarID, client]);

  useEffect(() => {
    if (avatarID === undefined || client === undefined) {
      return;
    }

    if (sessionRef.current.avatarID !== avatarID) {
      sessionRef.current = { avatarID, nodeIDs: new Set() };
    }

    const session = sessionRef.current;
    const delta = [...revealedNodeIDs].filter((nodeID) => !session.nodeIDs.has(nodeID));

    if (delta.length > 0) {
      ignoreRejection(
        runSeedReveal({
          client,
          avatarID,
          delta,
          sessionNodeIDs: session.nodeIDs,
          signal: controllerRef.current.signal,
        }),
        'a failed batch goes back to the nodes that the next reveal asks for',
      );
    }
  }, [avatarID, client, revealedNodeIDs]);
}

interface RunSeedRevealOptions {
  readonly client: WorkerClient;
  readonly avatarID: string;
  readonly delta: ReadonlyArray<string>;
  readonly sessionNodeIDs: Set<string>;
  readonly signal: AbortSignal;
}

async function runSeedReveal(options: RunSeedRevealOptions): Promise<void> {
  const avatarID = options.avatarID;
  const delta = options.delta;
  const signal = options.signal;

  for (const nodeID of delta) {
    options.sessionNodeIDs.add(nodeID);
  }

  for (let start = 0; start < delta.length; start += MAX_REVEAL_BATCH_NODES) {
    const batch = delta.slice(start, start + MAX_REVEAL_BATCH_NODES);

    try {
      const revealed = await orpc.activity.revealNodes.call(
        { avatarID, nodeIDs: batch },
        { signal },
      );

      const stamps = {
        keyVersion: revealed.keyVersion,
        secretRef: revealed.secretRef,
        secretVersion: revealed.secretVersion,
      };

      await sendIdleCacheNodeSeeds(
        options.client,
        { avatarID, seeds: revealed.nodes, stamps },
        signal,
      );
    } catch {
      for (const nodeID of delta.slice(start)) {
        options.sessionNodeIDs.delete(nodeID);
      }

      return;
    }
  }
}
