import { usePlayStore } from './use-play-store';

// the player has read why play stopped, until it goes on and stops again
export function setClosedStop() {
  usePlayStore.setState({ hasClosedStop: true });
}
