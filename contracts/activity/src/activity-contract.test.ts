import { expect, test } from 'bun:test';
import { OpenAPIGenerator } from '@orpc/openapi';
import { ZodToJsonSchemaConverter } from '@orpc/zod';
import { ERROR_STATUS_MAP } from '@vers/contract-base';
import { WORLD_COORD_MAX, WORLD_COORD_MIN } from '@vers/worldmap-core';
import { activityContract } from './activity-contract';
import { AdvanceCheckpointInvalidReasonSchema } from './advance-checkpoint-invalid-reason-schema';
import { CheckpointInvalidReasonSchema } from './checkpoint-invalid-reason-schema';
import { MAX_CATCH_UP_BATCH_CHECKPOINTS } from './max-catch-up-batch-checkpoints';
import { REVEAL_VIEWPORT_CELL_CAP } from './reveal-viewport-cell-cap';
import { requireZodSchema } from './test-utils/require-zod-schema';

test('it declares UNAUTHORIZED and FORBIDDEN on every owner-scoped procedure', () => {
  expect(activityContract.getCurrentActivity['~orpc'].errorMap).toContainAllKeys([
    'UNAUTHORIZED',
    'FORBIDDEN',
  ]);
});

test('it declares a bespoke CHECKPOINT_INVALID with its own status on trackActivityProgress', () => {
  const errorMap = activityContract.trackActivityProgress['~orpc'].errorMap;

  expect(errorMap).toContainKey('CHECKPOINT_INVALID');
  expect(ERROR_STATUS_MAP.CHECKPOINT_INVALID).toBe(422);
});

test('it accepts a start-hash mismatch as an advanceActivity checkpoint-invalid reason', () => {
  expect(AdvanceCheckpointInvalidReasonSchema.parse('start-hash-mismatch')).toBe(
    'start-hash-mismatch',
  );
});

test('it rejects a reason outside the advanceActivity checkpoint-invalid set', () => {
  const result = AdvanceCheckpointInvalidReasonSchema.safeParse('start-hash-mismatched');

  expect(result.error?.issues).toPartiallyContain({ path: [] });
});

test('it carries every batch reason into the advanceActivity checkpoint-invalid set', () => {
  expect(AdvanceCheckpointInvalidReasonSchema.options).toIncludeAllMembers(
    CheckpointInvalidReasonSchema.options,
  );
});

test('it declares the single-writer errors with their own statuses on trackActivityProgress', () => {
  const errorMap = activityContract.trackActivityProgress['~orpc'].errorMap;

  expect(errorMap).toContainKeys(['ACTIVITY_TERMINAL', 'SESSION_EVICTED']);
  expect(ERROR_STATUS_MAP.ACTIVITY_TERMINAL).toBe(409);
  expect(ERROR_STATUS_MAP.SESSION_EVICTED).toBe(403);
});

test('it declares a bespoke ACTIVITY_CAPPED with its own status on trackActivityProgress', () => {
  const errorMap = activityContract.trackActivityProgress['~orpc'].errorMap;

  expect(errorMap).toContainKey('ACTIVITY_CAPPED');
  expect(ERROR_STATUS_MAP.ACTIVITY_CAPPED).toBe(409);
});

test('it declares the start gates alongside its own continuation errors on advanceActivity', () => {
  expect(activityContract.advanceActivity['~orpc'].errorMap).toContainAllKeys([
    'UNAUTHORIZED',
    'FORBIDDEN',
    'ACTIVITY_CAPPED',
    'ACTIVITY_TERMINAL',
    'AVATAR_NOT_ACTIVE',
    'CHAIN_QUARANTINED',
    'CHECKPOINT_INVALID',
    'CONFLICT',
    'NODE_NOT_REVEALED',
    'NODE_UNKNOWN',
    'NOT_FOUND',
    'SESSION_EVICTED',
    'SIM_VERSION_EXPIRED',
    'SIM_VERSION_UNKNOWN',
  ]);
});

test('it maps a status to every start-related advanceActivity error', () => {
  expect(ERROR_STATUS_MAP.AVATAR_NOT_ACTIVE).toBe(409);
  expect(ERROR_STATUS_MAP.NODE_NOT_REVEALED).toBe(409);
  expect(ERROR_STATUS_MAP.NODE_UNKNOWN).toBe(404);
  expect(ERROR_STATUS_MAP.SIM_VERSION_EXPIRED).toBe(410);
  expect(ERROR_STATUS_MAP.SIM_VERSION_UNKNOWN).toBe(409);
});

test('it accepts a stale-chain-head CONFLICT on advanceActivity that carries the server anchor', () => {
  const data = {
    activityID: 'act_stale',
    anchor: { chainIndex: 4, nextSeed: 'seed_server_anchor' },
    appendedHead: 0,
    avatarID: 'avatar_stale',
    reason: 'stale-chain-head' as const,
  };

  const conflict = activityContract.advanceActivity['~orpc'].errorMap.CONFLICT;

  expect(conflict?.data?.parse(data)).toStrictEqual(data);
});

test('it accepts a stale-chain-head CONFLICT on advanceActivity with no anchor, as an older server sends it', () => {
  const data = {
    activityID: 'act_stale',
    appendedHead: 0,
    avatarID: 'avatar_stale',
    reason: 'stale-chain-head' as const,
  };

  const conflict = activityContract.advanceActivity['~orpc'].errorMap.CONFLICT;

  expect(conflict?.data?.parse(data)).toStrictEqual(data);
});

test('it accepts an advanceActivity request carrying an activity-start submission', () => {
  const input = {
    activityID: 'act_start',
    continuations: [
      {
        buildSnapshot: { level: 1, xp: 0 },
        checkpoints: [
          {
            hash: 'hash',
            payload: {
              chainIndex: 1,
              entropySource: 'server-key',
              nextSeed: 'seed',
              seed: 'seed',
              time: 0,
              type: 'completed',
            },
            prevHash: 'prev',
            version: 1,
          },
        ],
        id: 'act_continuation_1',
        startKey: 'continue_1',
      },
    ],
    expectedHead: 0,
    activityStart: {
      avatarID: 'avatar_1',
      buildSnapshot: { level: 1, xp: 0 },
      contentVersion: '2',
      encounterNode: { difficulty: 1 },
      keyVersion: 1,
      playedAt: null,
      predecessorActivityID: null,
      scopeID: '0_0',
      scopeType: 'world_map_node',
      secretRef: 'worldmap',
      secretVersion: 1,
      seed: '0123456789abcdef0123456789abcdef',
      simVersion: 'engine_hash',
      startChainIndex: 0,
      startHash: 'start_hash',
      startKey: 'start_act_start',
    },
  };

  expect(
    requireZodSchema(activityContract.advanceActivity['~orpc'].inputSchemas).safeParse(input)
      .success,
  ).toBe(true);
});

test('it accepts an activity-start-only advanceActivity request with no continuations', () => {
  const input = {
    activityID: 'act_start_only',
    continuations: [],
    expectedHead: 0,
    activityStart: {
      avatarID: 'avatar_1',
      buildSnapshot: { level: 1, xp: 0 },
      contentVersion: '2',
      playedAt: null,
      predecessorActivityID: null,
      scopeID: '0_0',
      scopeType: 'world_map_node',
      seed: '0123456789abcdef0123456789abcdef',
      simVersion: 'engine_hash',
      startChainIndex: 0,
      startHash: 'start_hash',
      startKey: 'start_act_start_only',
    },
  };

  expect(
    requireZodSchema(activityContract.advanceActivity['~orpc'].inputSchemas).safeParse(input)
      .success,
  ).toBe(true);
});

test('it rejects an advanceActivity request whose checkpoints exceed the cap across continuations', () => {
  const half = Math.ceil(MAX_CATCH_UP_BATCH_CHECKPOINTS / 2);

  const checkpoint = {
    hash: 'hash',
    payload: {
      chainIndex: 0,
      entropySource: 'server-key',
      nextSeed: 'seed',
      seed: 'seed',
      time: 0,
      type: 'progress',
    },
    prevHash: 'prev',
    version: 1,
  };

  // Each continuation is under the per-array cap; only their sum trips the aggregate bound.
  const input = {
    activityID: 'act_source',
    continuations: [
      {
        buildSnapshot: { level: 1, xp: 0 },
        checkpoints: Array.from({ length: half }, () => checkpoint),
        id: 'act_continuation_1',
        startKey: 'continue_1',
      },
      {
        buildSnapshot: { level: 1, xp: 0 },
        checkpoints: Array.from({ length: half + 1 }, () => checkpoint),
        id: 'act_continuation_2',
        startKey: 'continue_2',
      },
    ],
    expectedHead: 0,
  };

  const result = requireZodSchema(activityContract.advanceActivity['~orpc'].inputSchemas).safeParse(
    input,
  );

  expect(result?.success).toBe(false);
  expect(result?.error?.issues).toPartiallyContain({ path: [] });
});

test('it accepts an advanceActivity request at the aggregate checkpoint cap', () => {
  const checkpoint = {
    hash: 'hash',
    payload: {
      chainIndex: 0,
      entropySource: 'server-key',
      nextSeed: 'seed',
      seed: 'seed',
      time: 0,
      type: 'progress',
    },
    prevHash: 'prev',
    version: 1,
  };

  const input = {
    activityID: 'act_source',
    continuations: [
      {
        buildSnapshot: { level: 1, xp: 0 },
        checkpoints: Array.from({ length: MAX_CATCH_UP_BATCH_CHECKPOINTS }, () => checkpoint),
        id: 'act_continuation_1',
        startKey: 'continue_1',
      },
    ],
    expectedHead: 0,
  };

  expect(
    requireZodSchema(activityContract.advanceActivity['~orpc'].inputSchemas).safeParse(input)
      .success,
  ).toBe(true);
});

test('it rejects a trackActivityProgress batch past the checkpoint cap on the checkpoints path', () => {
  const checkpoint = {
    hash: 'hash',
    payload: {
      chainIndex: 0,
      entropySource: 'server-key',
      nextSeed: 'seed',
      seed: 'seed',
      time: 0,
      type: 'progress',
    },
    prevHash: 'prev',
    version: 1,
  };

  const input = {
    activityID: 'act_live',
    checkpoints: Array.from({ length: MAX_CATCH_UP_BATCH_CHECKPOINTS + 1 }, () => checkpoint),
    expectedHead: 0,
  };

  const result = requireZodSchema(
    activityContract.trackActivityProgress['~orpc'].inputSchemas,
  ).safeParse(input);

  expect(result?.success).toBe(false);
  expect(result?.error?.issues).toPartiallyContain({ path: ['checkpoints'] });
});

test('it accepts a trackActivityProgress batch at the checkpoint cap', () => {
  const checkpoint = {
    hash: 'hash',
    payload: {
      chainIndex: 0,
      entropySource: 'server-key',
      nextSeed: 'seed',
      seed: 'seed',
      time: 0,
      type: 'progress',
    },
    prevHash: 'prev',
    version: 1,
  };

  const input = {
    activityID: 'act_live',
    checkpoints: Array.from({ length: MAX_CATCH_UP_BATCH_CHECKPOINTS }, () => checkpoint),
    expectedHead: 0,
  };

  expect(
    requireZodSchema(activityContract.trackActivityProgress['~orpc'].inputSchemas).safeParse(input)
      .success,
  ).toBe(true);
});

test('it declares NOT_FOUND on getRevealedNodes', () => {
  expect(activityContract.getRevealedNodes['~orpc'].errorMap).toContainAllKeys([
    'UNAUTHORIZED',
    'FORBIDDEN',
    'NOT_FOUND',
  ]);
});

test('#getRevealedNodes accepts a viewport exactly at the cell cap', () => {
  const input = {
    avatarID: 'avatar_1',
    viewport: { maxCX: REVEAL_VIEWPORT_CELL_CAP - 1, maxCY: 0, minCX: 0, minCY: 0 },
  };

  expect(
    requireZodSchema(activityContract.getRevealedNodes['~orpc'].inputSchemas).safeParse(input)
      .success,
  ).toBe(true);
});

test('#getRevealedNodes rejects a viewport whose area exceeds the cell cap', () => {
  const input = {
    avatarID: 'avatar_1',
    viewport: { maxCX: REVEAL_VIEWPORT_CELL_CAP, maxCY: 0, minCX: 0, minCY: 0 },
  };

  const result = requireZodSchema(
    activityContract.getRevealedNodes['~orpc'].inputSchemas,
  ).safeParse(input);

  expect(result?.error?.issues.map((issue) => issue.message)).toStrictEqual([
    `viewport area may not exceed ${REVEAL_VIEWPORT_CELL_CAP} cells`,
  ]);
});

test('#getRevealedNodes rejects an inverted viewport', () => {
  const input = {
    avatarID: 'avatar_1',
    viewport: { maxCX: 0, maxCY: 0, minCX: 5, minCY: 0 },
  };

  const result = requireZodSchema(
    activityContract.getRevealedNodes['~orpc'].inputSchemas,
  ).safeParse(input);

  expect(result?.error?.issues.map((issue) => issue.message)).toStrictEqual([
    'viewport bounds are inverted',
  ]);
});

test('#getRevealedNodes rejects a viewport axis past the packable coordinate range', () => {
  const input = {
    avatarID: 'avatar_1',
    viewport: { maxCX: WORLD_COORD_MAX + 1, maxCY: 0, minCX: WORLD_COORD_MAX, minCY: 0 },
  };

  const result = requireZodSchema(
    activityContract.getRevealedNodes['~orpc'].inputSchemas,
  ).safeParse(input);

  expect(result?.error?.issues).toPartiallyContain({ path: ['viewport', 'maxCX'] });
});

test('#getRevealedNodes rejects a viewport axis below the packable coordinate range', () => {
  const input = {
    avatarID: 'avatar_1',
    viewport: { maxCX: 0, maxCY: 0, minCX: 0, minCY: WORLD_COORD_MIN - 1 },
  };

  const result = requireZodSchema(
    activityContract.getRevealedNodes['~orpc'].inputSchemas,
  ).safeParse(input);

  expect(result?.error?.issues).toPartiallyContain({ path: ['viewport', 'minCY'] });
});

test('#getRevealedNodes accepts a viewport at the edge of the packable coordinate range', () => {
  const input = {
    avatarID: 'avatar_1',
    viewport: {
      maxCX: WORLD_COORD_MAX,
      maxCY: WORLD_COORD_MIN + 1,
      minCX: WORLD_COORD_MAX - 1,
      minCY: WORLD_COORD_MIN,
    },
  };

  expect(
    requireZodSchema(activityContract.getRevealedNodes['~orpc'].inputSchemas).safeParse(input)
      .success,
  ).toBe(true);
});

test('it declares AVATAR_NOT_ACTIVE, NODE_UNKNOWN, and NOT_FOUND on revealNodes', () => {
  expect(activityContract.revealNodes['~orpc'].errorMap).toContainAllKeys([
    'UNAUTHORIZED',
    'FORBIDDEN',
    'AVATAR_NOT_ACTIVE',
    'NODE_UNKNOWN',
    'NOT_FOUND',
  ]);
});

test('it declares a bespoke NODE_UNKNOWN with its own status on revealNodes', () => {
  const errorMap = activityContract.revealNodes['~orpc'].errorMap;

  expect(errorMap).toContainKey('NODE_UNKNOWN');
  expect(ERROR_STATUS_MAP.NODE_UNKNOWN).toBe(404);
});

test('#revealNodes round-trips a valid stamps-and-nodes output through its output schema', () => {
  const output = {
    keyVersion: 1,
    nodes: [
      {
        contentVersion: '2',
        encounterNode: { difficulty: 3, poolID: 'pool_alpha' },
        genesisSeed: '0123456789abcdef0123456789abcdef',
        anchor: { chainIndex: 0, nextSeed: '0123456789abcdef0123456789abcdef' },
        nodeID: '1_0',
      },
    ],
    secretRef: 'worldmap',
    secretVersion: 1,
  };

  expect(
    requireZodSchema(activityContract.revealNodes['~orpc'].outputSchemas).parse(output),
  ).toStrictEqual(output);
});

test('#revealNodes rejects an output whose node is missing its genesis seed', () => {
  const output = {
    keyVersion: 1,
    nodes: [
      {
        contentVersion: '2',
        encounterNode: { difficulty: 3, poolID: 'pool_alpha' },
        nodeID: '1_0',
      },
    ],
    secretRef: 'worldmap',
    secretVersion: 1,
  };

  const result = requireZodSchema(activityContract.revealNodes['~orpc'].outputSchemas).safeParse(
    output,
  );

  expect(result?.error?.issues).toPartiallyContain({ path: ['nodes', 0, 'genesisSeed'] });
});

test('it generates a valid OpenAPI document from the activity contract', async () => {
  const generator = new OpenAPIGenerator({
    converters: [new ZodToJsonSchemaConverter()],
  });

  const document = await generator.generate(activityContract, {
    base: { info: { title: 'contract-activity', version: '0.0.0' } },
    errorStatuses: ERROR_STATUS_MAP,
  });

  const pathCount = Object.keys(document.paths!).length;

  expect(document.openapi).toBeDefined();
  expect(pathCount).toBeGreaterThan(0);
  expect(document.paths?.['/qa/accounts']?.post?.responses?.['422']).toBeDefined();
});

test('it declares CONFLICT, FORBIDDEN and a bespoke 422 QA_ACCOUNT_NAME_INVALID on createQAAccount', () => {
  const errorMap = activityContract.createQAAccount['~orpc'].errorMap;

  expect(errorMap).toContainAllKeys(['CONFLICT', 'FORBIDDEN', 'QA_ACCOUNT_NAME_INVALID']);
  expect(ERROR_STATUS_MAP.QA_ACCOUNT_NAME_INVALID).toBe(422);
});
