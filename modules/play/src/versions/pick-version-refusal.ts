import type { Entry } from '@vers/chain';
import type { DeliverReply } from '../types';

export type VersionRefusal = Extract<DeliverReply['outcome'], { kind: 'never' | 'wait' }>;

interface EntryState {
  readonly isOwnFormat: boolean;
  readonly isStageOpen: boolean;
  readonly goodForMs: number;
  readonly tipVersion: number | null;
}

export function pickVersionRefusal(
  entry: Pick<Entry, 'id' | 'role' | 'version'>,
  state: EntryState,
): VersionRefusal | null {
  if (state.tipVersion !== null && entry.version < state.tipVersion) {
    return { kind: 'never', fromID: entry.id, reason: 'version-went-back' };
  }

  // the stage could never close behind a newer version
  if (entry.role === 'other' && state.isStageOpen && entry.version !== state.tipVersion) {
    return { kind: 'never', fromID: entry.id, reason: 'malformed' };
  }

  // a stage that opened in time still closes on its own version, and so do the choices before it
  const isInStage =
    entry.role !== 'opens' && state.isStageOpen && entry.version === state.tipVersion;

  if (!state.isOwnFormat || (state.goodForMs === 0 && !isInStage)) {
    return { kind: 'never', fromID: entry.id, reason: 'version-expired' };
  }

  return null;
}
