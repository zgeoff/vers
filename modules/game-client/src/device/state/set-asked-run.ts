import type { AskedRun } from '../types';
import { usePlayStore } from './use-play-store';

export function setAskedRun(askedRun: AskedRun | null) {
  usePlayStore.setState({ askedRun });
}
