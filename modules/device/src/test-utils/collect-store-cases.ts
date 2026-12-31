import { collectAtomicCases } from './collect-atomic-cases';
import { collectBacklogCases } from './collect-backlog-cases';
import { collectCleanupCases } from './collect-cleanup-cases';
import { collectGearCases } from './collect-gear-cases';
import { collectGuardCases } from './collect-guard-cases';
import { collectOwnerCases } from './collect-owner-cases';
import { collectPlayStoreCases } from './collect-play-store-cases';
import { collectSavedPlayCases } from './collect-saved-play-cases';
import { collectSignInCases } from './collect-sign-in-cases';
import { collectSweepCases } from './collect-sweep-cases';
import { collectWipeCases } from './collect-wipe-cases';
import { collectWriterCases } from './collect-writer-cases';
import type { PlayStoreCase } from './types';

export function collectStoreCases(): ReadonlyArray<PlayStoreCase> {
  return [
    ...collectPlayStoreCases(),
    ...collectGuardCases(),
    ...collectSavedPlayCases(),
    ...collectAtomicCases(),
    ...collectCleanupCases(),
    ...collectWriterCases(),
    ...collectBacklogCases(),
    ...collectSweepCases(),
    ...collectOwnerCases(),
    ...collectSignInCases(),
    ...collectWipeCases(),
    ...collectGearCases(),
  ];
}
