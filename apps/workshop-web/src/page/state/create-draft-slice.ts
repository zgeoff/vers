import type { DraftState } from './types';

export function createDraftSlice(): DraftState {
  return { draftName: null, content: null, savedContent: null };
}
