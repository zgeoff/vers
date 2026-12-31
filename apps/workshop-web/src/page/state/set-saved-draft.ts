import type { Content } from '@vers/workshop-contract';
import { useWorkshopStore } from './use-workshop-store';

interface SavedDraft {
  // the draft that was open when the save began
  readonly openName: string | null;
  readonly name: string;
  readonly content: Content;
}

// Numbers that changed while the save ran stay unsaved. Another draft that opened meanwhile stays
// open under its own name.
export function setSavedDraft(saved: SavedDraft) {
  useWorkshopStore.setState((state) =>
    state.draftName === saved.openName
      ? { draftName: saved.name, savedContent: saved.content }
      : {},
  );
}
