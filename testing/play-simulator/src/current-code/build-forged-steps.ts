import type { CheckpointBatchEntry } from '@vers/contract-activity';
import { RewardSlotSchema, buildCheckpointHashFromEntry } from '@vers/contract-activity';
import { ActivityCheckpointType, isTerminalCheckpointType } from '@vers/idle-core';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { z } from 'zod';
import type { DeliveryTrick } from '../types';

const RewardSlotsSchema = z.array(RewardSlotSchema).default([]);

// Answers what the device sends in place of its own steps, or nothing when the trick has no place in
// this delivery.
export function buildForgedSteps(
  steps: ReadonlyArray<CheckpointBatchEntry>,
  trick: DeliveryTrick,
): ReadonlyArray<CheckpointBatchEntry> | undefined {
  const last = steps.at(-1);

  invariant(last, 'a delivery always carries at least one step');

  const isLastOfFight = isTerminalCheckpointType(last.payload.type);
  const earlier = steps.slice(0, -1);

  return match(trick)
    .with('change-fight', () => [
      ...earlier,
      buildSignedStep(last, { time: last.payload.time + 1 }),
    ])
    .with('claim-extra-item', () => {
      const slots = RewardSlotsSchema.parse(last.payload['rewardSlots']);
      const extra = { context: { nodeTier: 1 }, ordinal: slots.length };

      return [...earlier, buildSignedStep(last, { rewardSlots: [...slots, extra] })];
    })
    .with('claim-extra-xp', () => [...earlier, buildStepWithXP(last, getStepXP(last) + 1000)])
    .with('claim-fractional-xp', () => [...earlier, buildStepWithXP(last, 1.5)])
    .with('claim-huge-xp', () => [...earlier, buildStepWithXP(last, 3_000_000_000)])
    .with('claim-text-xp', () => [...earlier, buildStepWithXP(last, 'plenty')])
    .with('leave-out-final-reward', () =>
      isLastOfFight ? [...earlier, buildSignedStep(last, { rewards: undefined })] : undefined,
    )
    .with('play-past-the-end', () => (isLastOfFight ? [...steps, buildStepAfter(last)] : undefined))
    .exhaustive();
}

function buildSignedStep(
  step: Readonly<CheckpointBatchEntry>,
  changes: Readonly<Record<string, unknown>>,
): CheckpointBatchEntry {
  const changed = { ...step, payload: { ...step.payload, ...changes } };

  return { ...changed, hash: buildCheckpointHashFromEntry(changed) };
}

const RewardsSchema = z.looseObject({ xp: z.number() });

function buildStepWithXP(step: Readonly<CheckpointBatchEntry>, xp: unknown): CheckpointBatchEntry {
  const rewards = RewardsSchema.parse(step.payload['rewards']);

  return buildSignedStep(step, { rewards: { ...rewards, xp } });
}

function getStepXP(step: Readonly<CheckpointBatchEntry>): number {
  return RewardsSchema.parse(step.payload['rewards']).xp;
}

function buildStepAfter(step: Readonly<CheckpointBatchEntry>): CheckpointBatchEntry {
  const next = { ...step, prevHash: step.hash, version: step.version + 1 };

  return buildSignedStep(next, {
    chainIndex: step.payload.chainIndex + 1,
    seed: step.payload.nextSeed,
    type: ActivityCheckpointType.Progress,
  });
}
