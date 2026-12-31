import type { Content } from '@vers/workshop-contract';
import { useWorkshopStore } from './use-workshop-store';

// The draft now starts from the version that it became, and numbers that changed while the publish
// ran stay unsaved.
export function setPublished(published: Content, contentVersion: string) {
  useWorkshopStore.setState((state) => ({
    content: state.content ? { ...state.content, contentVersion } : null,
    savedContent: { ...published, contentVersion },
  }));
}
