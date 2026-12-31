import { create } from 'zustand';
import { createDraftSlice } from './create-draft-slice';
import { createViewSlice } from './create-view-slice';
import type { DraftState, ViewState } from './types';

export const useWorkshopStore = create<DraftState & ViewState>(() => ({
  ...createDraftSlice(),
  ...createViewSlice(),
}));
