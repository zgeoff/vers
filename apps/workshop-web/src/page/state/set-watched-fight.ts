import type { WatchedFight } from './types';
import { useWorkshopStore } from './use-workshop-store';

export function setWatchedFight(watchedFight: WatchedFight | null) {
  useWorkshopStore.setState({ watchedFight });
}
