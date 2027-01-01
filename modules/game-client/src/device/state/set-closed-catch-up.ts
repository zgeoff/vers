import { usePlayStore } from './use-play-store';

export function setClosedCatchUp(closedCatchUpMs: number | null) {
  usePlayStore.setState({ closedCatchUpMs });
}
