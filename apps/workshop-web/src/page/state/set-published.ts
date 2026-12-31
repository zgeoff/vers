import type { Content } from '@vers/workshop-contract';
import { useWorkshopStore } from './use-workshop-store';

// The draft now starts from the version that it became, and numbers that changed while the publish
// ran stay unsaved. Another draft that opened meanwhile keeps its own version.
export function setPublished(draftName: string | null, published: Content, contentVersion: string) {
  useWorkshopStore.setState((state) =>
    state.draftName === draftName && state.content
      ? {
          content: { ...state.content, contentVersion },
          savedContent: { ...published, contentVersion },
        }
      : {},
  );
}
