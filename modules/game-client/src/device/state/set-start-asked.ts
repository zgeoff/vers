import { usePlayStore } from './use-play-store';

export function setStartAsked(isStartAsked: boolean) {
  usePlayStore.setState({ isStartAsked });
}
