import { usePlayStore } from './use-play-store';

export function setRosterNews(rosterNews: string | null) {
  usePlayStore.setState({ rosterNews });
}
