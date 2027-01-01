import { usePlayStore } from './use-play-store';

export function setStartNode(startNodeID: string | null) {
  usePlayStore.setState({ startNodeID });
}
