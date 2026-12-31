import type { Range } from './types';
import { useWorkshopStore } from './use-workshop-store';

export function setRange(range: Range | null) {
  useWorkshopStore.setState({ range });
}
