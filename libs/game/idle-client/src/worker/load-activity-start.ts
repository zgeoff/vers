import type { ActivityData } from '@vers/contract-activity';
import { buildStartHash } from '@vers/contract-activity';
import { buildOptimisticBuildSnapshot } from './build-optimistic-build-snapshot';
import type { WorkerContext } from './types';

interface LoadActivityStartInput {
  readonly avatarID: string;

  readonly predecessorActivityID?: string | undefined;

  readonly scopeID: string;
  readonly scopeType: string;
  readonly startKey: string;
}

export async function loadActivityStart(
  context: WorkerContext,
  input: Readonly<LoadActivityStartInput>,
): Promise<ActivityData | null> {
  const nodeSeed = await context.getOutbox().readNodeSeed(input.avatarID, input.scopeID);

  if (nodeSeed === undefined) {
    return null;
  }

  const stamps = await context.getOutbox().readStartStamps();

  if (stamps === undefined) {
    return null;
  }

  const simVersion = context.getBundledEngineHash();

  if (simVersion === undefined) {
    return null;
  }

  const buildSnapshot = buildOptimisticBuildSnapshot(context, input.avatarID);

  const predecessorActivityID = await resolvePredecessorID(context, input);

  const startHash = buildStartHash({
    contentVersion: nodeSeed.contentVersion,
    encounterNode: nodeSeed.encounterNode,
    keyVersion: stamps.keyVersion,
    seed: nodeSeed.anchor.nextSeed,
    simVersion,
  });

  const now = new Date(context.getClock().now());

  return {
    appendedAt: null,
    appendedHead: 0,
    avatarID: input.avatarID,
    buildSnapshot,
    contentVersion: nodeSeed.contentVersion,
    createdAt: now,
    encounterNode: nodeSeed.encounterNode,
    id: `act_${context.createID()}`,
    keyVersion: stamps.keyVersion,
    lastHash: startHash,
    playedAt: now,
    predecessorActivityID,
    scopeID: input.scopeID,
    scopeType: input.scopeType,
    secretRef: stamps.secretRef,
    secretVersion: stamps.secretVersion,
    seed: nodeSeed.anchor.nextSeed,
    simVersion,
    startChainIndex: nodeSeed.anchor.chainIndex,
    startHash,
    startKey: input.startKey,
    startedAt: now,
    status: 'active',
    stoppedAt: null,
    updatedAt: now,
    verifiedAt: null,
    verifiedHead: 0,
  };
}

function resolvePredecessorID(
  context: WorkerContext,
  input: Readonly<LoadActivityStartInput>,
): Promise<null | string> {
  if (input.predecessorActivityID !== undefined) {
    return Promise.resolve(input.predecessorActivityID);
  }

  return context.getOutbox().readNextPredecessorID(input.avatarID);
}
