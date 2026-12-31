import { replaceNumber } from '@vers/workshop/numbers';
import { useWorkshopStore } from './use-workshop-store';

export function setNumber(path: string, value: number) {
  useWorkshopStore.setState((state) =>
    state.content ? { content: replaceNumber(state.content, path, value) ?? state.content } : {},
  );
}
