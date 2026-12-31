import { useWorkshopStore } from './use-workshop-store';

// A publish refuses content that names an older version than the live one.
export function setContentVersion(contentVersion: string) {
  useWorkshopStore.setState((state) =>
    state.content ? { content: { ...state.content, contentVersion } } : {},
  );
}
