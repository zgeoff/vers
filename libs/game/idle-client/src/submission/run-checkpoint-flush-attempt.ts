import { ORPCError, isDefinedError, safe } from '@orpc/client';
import { MAX_CATCH_UP_BATCH_CHECKPOINTS } from '@vers/contract-activity';
import type { TraceContext } from '@vers/trace';
import { buildTraceparent } from '@vers/trace';
import { fromPromise } from 'xstate';
import type { IngestActivityStartOutcome } from './ingest-activity-start';
import { isRateLimitedError } from './is-rate-limited-error';
import type { Outbox } from './outbox';
import { TERMINAL_CHECKPOINT_TYPES } from './terminal-checkpoint-types';
import type { ActivityServiceClient, QueuedCheckpoint } from './types';

export type FlushOutcome =
  | { readonly appendedHead: number; readonly type: 'capped' }
  | { readonly appendedHead: number; readonly type: 'conflict' }
  | { readonly appendedHead: number; readonly tailQueued: boolean; readonly type: 'success' }
  | { readonly reason: string; readonly traceID: string; readonly type: 'transport-failure' }
  | {
      readonly appendedHead: number | undefined;
      readonly error: unknown;
      readonly type: 'callback-failed';
    }
  | { readonly reason: string; readonly type: 'invalid' }
  | { readonly type: 'empty' }
  | { readonly type: 'held-defined-error' }
  | { readonly type: 'not-found' }
  | { readonly type: 'session-evicted' }
  | { readonly type: 'terminal' }
  | { readonly type: 'throttled' };

interface FlushAttemptInput {
  readonly activityID: string;
  readonly client: Pick<ActivityServiceClient, 'trackActivityProgress'>;
  readonly createTrace: () => TraceContext;
  readonly expectedHead: number;

  readonly ingestActivityStart:
    | ((activityID: string) => Promise<IngestActivityStartOutcome>)
    | undefined;

  readonly outbox: Pick<
    Outbox,
    'readQueuedCheckpoints' | 'removeConfirmedCheckpoints' | 'removeQueuedCheckpoints'
  >;
  readonly onAcked: ((activityID: string, appendedHead: number) => void) | undefined;
  readonly onActivityEnded: ((activityID: string) => void) | undefined;
  readonly onCapped: ((activityID: string, appendedHead: number) => void) | undefined;
  readonly onEvicted: ((activityID: string) => void) | undefined;
  readonly onInvalid: (activityID: string, reason: string, traceID?: string) => void;
  readonly onServerContact: (() => void) | undefined;
}

export const runCheckpointFlushAttempt = fromPromise<FlushOutcome, FlushAttemptInput>(
  async (args) => {
    const input = args.input;
    let serverAnswered = false;
    let settledHead: number | undefined;

    try {
      // the same per-request cap as an offline catch-up: a queue past it goes out as a prefix, and
      // the tail rides the flush that follows the acknowledgement; one row past the cap is read only
      // to learn that a tail exists
      const queued = await input.outbox.readQueuedCheckpoints(
        input.activityID,
        MAX_CATCH_UP_BATCH_CHECKPOINTS + 1,
      );

      if (queued.length === 0) {
        return { type: 'empty' };
      }

      const rows = queued.slice(0, MAX_CATCH_UP_BATCH_CHECKPOINTS);
      const tailQueued = queued.length > rows.length;
      const trace = input.createTrace();
      let retriedAfterIngest = false;

      while (true) {
        const [error, result] = await safe(
          input.client.trackActivityProgress(
            { activityID: input.activityID, checkpoints: rows, expectedHead: input.expectedHead },
            { context: { traceparent: buildTraceparent(trace) } },
          ),
        );

        if (error === null) {
          serverAnswered = true;

          await input.outbox.removeConfirmedCheckpoints(input.activityID, result.appendedHead);

          settledHead = result.appendedHead;
          input.onAcked?.(input.activityID, result.appendedHead);

          if (hasAckedTerminal(rows, result.appendedHead)) {
            input.onActivityEnded?.(input.activityID);
          }

          return { appendedHead: result.appendedHead, tailQueued, type: 'success' };
        }

        // a rate limit is an answer from the web app, so it holds the queue on the backoff without
        // reporting the connection lost or found: either report would run a reconnect recovery,
        // whose flush adds to the traffic the limit refused
        if (isRateLimitedError(error)) {
          return { type: 'throttled' };
        }

        if (!isDefinedError(error)) {
          const reason =
            error instanceof ORPCError ? `${error.code}: ${error.message}` : String(error);

          return { reason, traceID: trace.traceID, type: 'transport-failure' };
        }

        serverAnswered = true;

        if (error.code === 'ACTIVITY_CAPPED') {
          await input.outbox.removeQueuedCheckpoints(input.activityID);

          input.onCapped?.(input.activityID, error.data.appendedHead);

          return { appendedHead: error.data.appendedHead, type: 'capped' };
        }

        if (error.code === 'ACTIVITY_TERMINAL') {
          await input.outbox.removeQueuedCheckpoints(input.activityID);

          input.onActivityEnded?.(input.activityID);

          if (error.data.status === 'capped') {
            input.onCapped?.(input.activityID, error.data.appendedHead);
          }

          return { type: 'terminal' };
        }

        if (error.code === 'SESSION_EVICTED') {
          await input.outbox.removeQueuedCheckpoints(input.activityID);

          input.onEvicted?.(input.activityID);

          return { type: 'session-evicted' };
        }

        if (error.code === 'CONFLICT') {
          await input.outbox.removeConfirmedCheckpoints(input.activityID, error.data.appendedHead);

          return { appendedHead: error.data.appendedHead, type: 'conflict' };
        }

        if (error.code === 'CHECKPOINT_INVALID') {
          input.onInvalid(input.activityID, error.data.reason, trace.traceID);

          return { reason: error.data.reason, type: 'invalid' };
        }

        if (error.code !== 'NOT_FOUND') {
          return { type: 'held-defined-error' };
        }

        if (retriedAfterIngest || input.ingestActivityStart === undefined) {
          await input.outbox.removeQueuedCheckpoints(input.activityID);

          return { type: 'not-found' };
        }

        const ingestOutcome = await input.ingestActivityStart(input.activityID);

        // NOT_FOUND was a defined reply, so the server was reached, but the start cannot ingest
        // yet; hold the queue without counting it as an unanswered flush toward a stall
        if (ingestOutcome === 'deferred') {
          return { type: 'held-defined-error' };
        }

        if (ingestOutcome === 'rejected') {
          await input.outbox.removeQueuedCheckpoints(input.activityID);

          return { type: 'not-found' };
        }

        // ingested or absent: the row now exists at head 0 server-side, so retry the same batch
        // once; a genuinely gone activity NOT_FOUNDs again and discards under the guard, never
        // ingesting twice
        retriedAfterIngest = true;
      }
    } catch (error) {
      return { appendedHead: settledHead, error, type: 'callback-failed' };
    } finally {
      if (serverAnswered) {
        input.onServerContact?.();
      }
    }
  },
);

function hasAckedTerminal(rows: ReadonlyArray<QueuedCheckpoint>, appendedHead: number): boolean {
  return rows.some(
    (row) => TERMINAL_CHECKPOINT_TYPES.has(row.payload.type) && row.version <= appendedHead,
  );
}
