import { usePlayStore } from './use-play-store';

export function setEngagedNode(engagedNodeID: string | null) {
  usePlayStore.setState({ engagedNodeID });
}
