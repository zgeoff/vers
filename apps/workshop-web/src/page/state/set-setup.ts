import type { Setup } from './types';
import { useWorkshopStore } from './use-workshop-store';

export function setSetup(changed: Partial<Setup>) {
  useWorkshopStore.setState((state) => ({
    setup: { ...state.setup, ...changed },
    watchedFight: null,
  }));
}
