import type { ActivityCheckpoint } from '@vers/idle-core';
import { ActivityCheckpointType } from '@vers/idle-core';
import type { TraceContext } from '@vers/trace';
import { createTraceContext } from '@vers/trace';
import type { Clock } from '@zgeoff/std';
import { ignoreRejection, systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import type { ActorOptions, ActorRefFromLogic, AnyActorLogic } from 'xstate';
import { createActor, waitFor } from 'xstate';
import { buildCheckpointBatchEntry } from './build-checkpoint-batch-entry';
import { buildRetryBackoffMS } from './build-retry-backoff-ms';
import type { CheckpointActivityChildRef } from './checkpoint-submitter-machine';
import { checkpointSubmitterMachine } from './checkpoint-submitter-machine';
import { collectChainBlockedActivityIDs } from './collect-chain-blocked-activity-ids';
import {
  ENTROPY_SOURCE_SERVER_KEY,
  PROGRESS_FLUSH_INTERVAL_MS,
  RETRY_BACKOFF_CAP_MS,
} from './constants';
import type { IngestActivityStartOutcome } from './ingest-activity-start';
import { JournalWriteError } from './journal-write-error';
import type { Outbox } from './outbox';
import type { FlushOutcome } from './run-checkpoint-flush-attempt';
import { TERMINAL_CHECKPOINT_TYPES } from './terminal-checkpoint-types';
import type {
  ActivityServiceClient,
  ActivitySubmissionContext,
  CheckpointJournal,
  NodeAnchorAdvance,
  SubmitterActivityState,
} from './types';

export interface CheckpointSubmitter {
  collectActivityStates: () => ReadonlyArray<SubmitterActivityState>;

  registerActivity: (context: Readonly<ActivitySubmissionContext>) => Promise<void>;

  submit: (
    activityID: string,
    checkpoint: Readonly<ActivityCheckpoint>,
  ) => Promise<number | undefined>;

  flushHeld: () => Promise<void>;

  flushNow: (activityID: string) => Promise<void>;

  isEvicted: (activityID: string) => boolean;

  removeEviction: (activityID: string) => void;

  removeRegistrations: (avatarIDs?: ReadonlyArray<string>) => void;
}

interface CreateCheckpointSubmitterOptions {
  readonly actor?: ActorRefFromLogic<typeof checkpointSubmitterMachine>;

  readonly client: Pick<ActivityServiceClient, 'trackActivityProgress'>;

  readonly ingestActivityStart?: (activityID: string) => Promise<IngestActivityStartOutcome>;

  readonly journal?: CheckpointJournal;

  readonly outbox: Outbox;

  readonly createTrace?: () => TraceContext;

  // the moment that the play now being simulated stands for
  readonly getPlayedAtMs?: () => number;

  readonly timers?: Pick<Clock, 'schedule'>;

  readonly onAcked?: (activityID: string, appendedHead: number) => void;
  readonly onActivityEnded?: (activityID: string) => void;

  readonly onCapped?: (activityID: string, appendedHead: number) => void;

  readonly onFlushStalled?: (activityID: string, reason: string, traceID: string) => void;

  readonly onInvalid: (activityID: string, reason: string, traceID?: string) => void;

  readonly onEvicted?: (activityID: string) => void;

  readonly onJournalFailure?: (failure: Readonly<JournalWriteError>) => void;

  readonly onJournalUnreadable?: (
    activityID: string,
    receivedVersion: number,
    error: unknown,
  ) => void;

  readonly onSaved?: (activityID: string, version: number) => void;

  readonly onFlushSettled?: (activityID: string, outcome: Readonly<FlushOutcome>) => void;

  readonly onHeld?: (activityID: string) => void;

  readonly onRetryFailed?: (activityID: string, error: unknown) => void;

  readonly onServerContact?: () => void;

  readonly scheduleFlush?: (flush: () => Promise<void>) => void;

  readonly clock?: ActorOptions<AnyActorLogic>['clock'];

  readonly signal?: AbortSignal;
}

interface WriteCursor {
  readonly avatarID: string | undefined;
  nextVersion: number;
  prevHash: string;
  previousNextSeed: string;
  readonly scopeID: string | undefined;
  readonly startChainIndex: number;
}

export function createCheckpointSubmitter(
  options: Readonly<CreateCheckpointSubmitterOptions>,
): CheckpointSubmitter {
  const writeCursors = new Map<string, WriteCursor>();
  const registrations = new Map<string, Promise<void>>();

  const journal = options.journal ?? options.outbox;

  // an options object carrying `clock: undefined` clobbers the actor system's default clock, so
  // the option is only forwarded when a caller actually injected one
  const actorOptions = options.clock === undefined ? undefined : { clock: options.clock };

  const parentActor =
    options.actor ?? createActor(checkpointSubmitterMachine, actorOptions).start();

  const retryTimings = {
    maxTimeout: RETRY_BACKOFF_CAP_MS,
    minTimeout: PROGRESS_FLUSH_INTERVAL_MS,
  };

  const scheduleFlush: (flush: () => Promise<void>) => void =
    options.scheduleFlush ??
    ((flush) => {
      (options.timers ?? systemClock).schedule(() => {
        ignoreRejection(
          flush(),
          'the activity machine reports a failed flush, and this wait rejects only once it stops',
        );
      }, PROGRESS_FLUSH_INTERVAL_MS);
    });

  const findChild = (activityID: string): CheckpointActivityChildRef | undefined =>
    parentActor.getSnapshot().context.children.get(activityID);

  const makeScheduleProgressFlush =
    (activityID: string): (() => void) =>
    () => {
      scheduleFlush(async () => {
        const child = findChild(activityID);

        if (child === undefined || !child.getSnapshot().matches('scheduled')) {
          return;
        }

        child.send({ type: 'FLUSH_DUE' });

        await waitFor(child, (snapshot) => !snapshot.matches('flushing'));
      });
    };

  // a reporting observer never interrupts the transition it observes: the journal row is written
  // and the cursor has moved whatever the observer does with the news
  const emitSaved = (activityID: string, version: number): void => {
    try {
      options.onSaved?.(activityID, version);
    } catch {
      // contained: see above
    }
  };

  const createActivityRegistration = async (
    context: Readonly<ActivitySubmissionContext>,
  ): Promise<void> => {
    let rows;

    try {
      rows = await journal.readQueuedCheckpoints(context.activityID);
    } catch (error) {
      // a reporting observer never replaces the invalidation that keeps the stream from resuming
      try {
        options.onJournalUnreadable?.(context.activityID, context.appendedHead, error);
      } catch {
        // contained: see above
      }

      options.onInvalid(context.activityID, `pending-checkpoint read failed: ${String(error)}`);

      return;
    }

    const lastRow = rows.at(-1);

    const cursor: WriteCursor = {
      avatarID: context.avatarID,
      nextVersion: context.appendedHead + 1,
      prevHash: context.lastHash,
      previousNextSeed: context.previousNextSeed ?? '',
      scopeID: context.scopeID,
      startChainIndex: context.startChainIndex,
    };

    let terminalQueued = false;
    let latestQueuedVersion: number | undefined;

    if (lastRow !== undefined) {
      cursor.nextVersion = lastRow.version + 1;
      cursor.prevHash = lastRow.hash;
      cursor.previousNextSeed = lastRow.payload.nextSeed;
      terminalQueued = TERMINAL_CHECKPOINT_TYPES.has(lastRow.payload.type);
      latestQueuedVersion = lastRow.version;

      emitSaved(context.activityID, lastRow.version);

      // an outbox can hold a checkpoint past its node's cached anchor, and a start minted from that
      // anchor reuses the checkpoint's positions, which the server refuses as stale
      const advance = buildNodeAnchorAdvance(cursor, lastRow.version, lastRow.payload);

      if (advance !== undefined) {
        await journal.writeNodeAnchor(advance.avatarID, advance.nodeID, advance.anchor);
      }
    }

    writeCursors.set(context.activityID, cursor);

    parentActor.send({
      activityID: context.activityID,
      client: options.client,
      expectedHead: context.appendedHead,
      ingestActivityStart: options.ingestActivityStart,
      latestQueuedVersion,
      outbox: options.outbox,
      createTrace: options.createTrace ?? createTraceContext,
      onAcked: options.onAcked,
      onActivityEnded: options.onActivityEnded,
      onCapped: options.onCapped,
      onEvicted: options.onEvicted,
      onFlushSettled: options.onFlushSettled,
      onInvalid: options.onInvalid,
      onServerContact: options.onServerContact,
      retryTimings,
      scheduleProgressFlush: makeScheduleProgressFlush(context.activityID),
      signal: options.signal,
      terminalQueued,
      type: 'REGISTER',
    });

    const child = findChild(context.activityID);

    invariant(child !== undefined, 'expected the just-spawned child to be reachable by its id');

    // wired before any event can start a flush, so no emission is ever missed
    child.on('flushStalled', (emitted) => {
      options.onFlushStalled?.(emitted.activityID, emitted.reason, emitted.traceID);
    });

    child.on('held', (emitted) => {
      options.onHeld?.(emitted.activityID);
    });

    child.on('retryFailed', (emitted) => {
      options.onRetryFailed?.(emitted.activityID, emitted.error);
    });

    child.subscribe((snapshot) => {
      if (snapshot.status === 'done') {
        writeCursors.delete(context.activityID);
        registrations.delete(context.activityID);
      }
    });
  };

  const flushNow = async (activityID: string): Promise<void> => {
    const child = findChild(activityID);

    if (child === undefined) {
      return;
    }

    child.send({ type: 'FLUSH_NOW' });

    await waitFor(child, (snapshot) => !snapshot.matches('flushing'));
  };

  const registerActivity = async (context: Readonly<ActivitySubmissionContext>): Promise<void> => {
    // a fresh registration supersedes any recorded eviction: the caller re-attaches only after
    // taking the writer back, so the stream is live again for this session
    parentActor.send({ activityID: context.activityID, type: 'REMOVE_EVICTION' });

    const existing = registrations.get(context.activityID);

    if (existing !== undefined) {
      await existing;

      return;
    }

    const seeding = createActivityRegistration(context);

    registrations.set(context.activityID, seeding);

    try {
      await seeding;
    } catch (error) {
      if (registrations.get(context.activityID) === seeding) {
        registrations.delete(context.activityID);
      }

      throw error;
    }

    await flushNow(context.activityID);
  };

  const submit = async (
    activityID: string,
    checkpoint: Readonly<ActivityCheckpoint>,
  ): Promise<number | undefined> => {
    const registration = registrations.get(activityID);

    if (registration === undefined) {
      return undefined;
    }

    await registration;

    // a concurrent flush can drain a terminal checkpoint and evict the activity while this
    // submission awaits its registration — the checkpoint is dropped exactly like one for a
    // never-attached activity
    const cursor = writeCursors.get(activityID);
    const child = findChild(activityID);

    if (cursor === undefined || child === undefined || child.getSnapshot().matches('invalid')) {
      return undefined;
    }

    const entry = buildCheckpointBatchEntry({
      checkpoint,
      entropySource: ENTROPY_SOURCE_SERVER_KEY,
      prevHash: cursor.prevHash,
      previousNextSeed: cursor.previousNextSeed,
      startChainIndex: cursor.startChainIndex,
      version: cursor.nextVersion,
    });

    // a checkpoint the journal refused is not in the outbox, so the cursor stays where it was and
    // the failure propagates to the tick loop, which stops rather than simulate past an unsaved step
    try {
      await journal.writeQueuedCheckpoint(
        activityID,
        entry,
        buildNodeAnchorAdvance(cursor, entry.version, entry.payload),
        (options.getPlayedAtMs ?? systemClock.now)(),
      );
    } catch (error) {
      const failure = new JournalWriteError(
        activityID,
        child.getSnapshot().context.expectedHead,
        error,
      );

      // a reporting observer never replaces the classified failure the tick loop stops on
      try {
        options.onJournalFailure?.(failure);
      } catch {
        // contained: see above
      }

      throw failure;
    }

    cursor.prevHash = entry.hash;
    cursor.previousNextSeed = entry.payload.nextSeed;
    cursor.nextVersion += 1;

    emitSaved(activityID, entry.version);

    const isTerminal = TERMINAL_CHECKPOINT_TYPES.has(checkpoint.type);

    child.send({ isTerminal, type: 'QUEUED', version: entry.version });

    if (isTerminal) {
      await waitFor(child, (snapshot) => !snapshot.matches('flushing'));
    }

    return entry.version;
  };

  // a start behind a predecessor the outbox still holds is refused as a stale chain head until that
  // predecessor ends, so it waits for the successor flush that end triggers, or for its own backoff
  const flushHeld = async (): Promise<void> => {
    const starts = await options.outbox.readAllActivityStarts();

    const children = parentActor.getSnapshot().context.children;
    const blockedIDs = collectChainBlockedActivityIDs(starts, new Set(children.keys()));

    await Promise.allSettled(
      [...children.entries()]
        .filter(([activityID]) => !blockedIDs.has(activityID))
        .map(([, child]) => {
          child.send({ type: 'FLUSH_HELD' });

          return waitFor(child, (snapshot) => !snapshot.matches('flushing'));
        }),
    );
  };

  const isEvicted = (activityID: string): boolean =>
    parentActor.getSnapshot().context.evictedActivityIDs.has(activityID);

  const collectActivityStates = (): ReadonlyArray<SubmitterActivityState> =>
    [...parentActor.getSnapshot().context.children.entries()].map(([activityID, child]) => {
      const snapshot = child.getSnapshot();
      const state = snapshot.value;

      return {
        activityID,
        expectedHead: snapshot.context.expectedHead,
        latestQueuedVersion: snapshot.context.latestQueuedVersion ?? null,
        retryAttempt: snapshot.context.retryAttempt,
        retryDelayMs:
          state === 'retrying'
            ? buildRetryBackoffMS(snapshot.context.retryTimings, snapshot.context.retryAttempt)
            : null,
        state,
      };
    });

  const removeEviction = (activityID: string): void => {
    parentActor.send({ activityID, type: 'REMOVE_EVICTION' });
  };

  // a discard clears the queue a registration's cursor was built from, so the next registration
  // of the activity seeds its cursor from the server head again
  const removeRegistrations = (avatarIDs?: ReadonlyArray<string>): void => {
    const activityIDs = [...registrations.keys()].filter((activityID) => {
      const ownerAvatarID = writeCursors.get(activityID)?.avatarID;

      return (
        avatarIDs === undefined ||
        (ownerAvatarID !== undefined && avatarIDs.includes(ownerAvatarID))
      );
    });

    for (const activityID of activityIDs) {
      findChild(activityID)?.send({ type: 'DISCARDED' });
      writeCursors.delete(activityID);
      registrations.delete(activityID);
    }
  };

  return {
    collectActivityStates,
    flushHeld,
    flushNow,
    isEvicted,
    registerActivity,
    removeEviction,
    removeRegistrations,
    submit,
  };
}

// the server's appended anchor never moves on a started checkpoint, which draws nothing from the
// seed, so a cache that moved would mint the next start one position past the server's anchor
const ANCHOR_HOLDING_CHECKPOINT_TYPES: ReadonlySet<string> = new Set([
  ActivityCheckpointType.Started,
]);

function buildNodeAnchorAdvance(
  cursor: Readonly<WriteCursor>,
  version: number,
  payload: Readonly<{ nextSeed: string; type: string }>,
): NodeAnchorAdvance | undefined {
  if (
    cursor.avatarID === undefined ||
    cursor.scopeID === undefined ||
    ANCHOR_HOLDING_CHECKPOINT_TYPES.has(payload.type)
  ) {
    return undefined;
  }

  return {
    anchor: { chainIndex: cursor.startChainIndex + version, nextSeed: payload.nextSeed },
    avatarID: cursor.avatarID,
    nodeID: cursor.scopeID,
  };
}
