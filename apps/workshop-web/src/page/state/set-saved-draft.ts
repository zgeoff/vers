import type { Content } from '@vers/workshop-contract';
import { useWorkshopStore } from './use-workshop-store';

// Numbers that changed while the save ran stay unsaved.
export function setSavedDraft(draftName: string, savedContent: Content) {
  useWorkshopStore.setState({ draftName, savedContent });
}
