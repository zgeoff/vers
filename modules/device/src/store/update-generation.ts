import type { AvatarRow, Draft } from '../types';
import { buildNumber } from './build-number';
import { updateSummary } from './update-summary';

export function updateGeneration(draft: Draft, row: AvatarRow) {
  return updateSummary(row, { generation: buildNumber(draft) });
}
