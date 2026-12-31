import type { Content } from '@vers/workshop-contract';
import { useEffect } from 'react';
import { setOpenDraft, useWorkshopStore } from '../state';
import { hasSameContent } from './has-same-content';

// Opens the live numbers at the start, and follows a newer live version while no draft is open and
// nothing has changed.
export function useOpenLive(live: Content | undefined) {
  useEffect(() => {
    if (!live) {
      return;
    }

    const state = useWorkshopStore.getState();

    const isUntouched =
      state.draftName === null &&
      state.content !== null &&
      state.savedContent !== null &&
      state.content['contentVersion'] !== live['contentVersion'] &&
      hasSameContent(state.content, state.savedContent);

    if (state.content === null || isUntouched) {
      setOpenDraft(null, live);
    }
  }, [live]);
}
