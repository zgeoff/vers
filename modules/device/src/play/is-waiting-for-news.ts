import type { DeviceStatus } from '../types';

// A delivery can end any stop but these two, by bringing more time, newer rules or a missing file.
export function isWaitingForNews(status: DeviceStatus) {
  const doing = status.doing;

  return doing.kind === 'stopped' && !['cannot-save', 'step-differs'].includes(doing.reason);
}
