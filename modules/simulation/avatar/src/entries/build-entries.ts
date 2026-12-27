import type { Entries } from '../types';
import { buildCloseStage } from './build-close-stage';
import { buildOpenStage } from './build-open-stage';

export function buildEntries(): Entries {
  return { 'open-stage': buildOpenStage(), 'close-stage': buildCloseStage() };
}
