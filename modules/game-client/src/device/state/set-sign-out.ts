import type { SignOutEnd } from '../types';
import { usePlayStore } from './use-play-store';

export function setSignOut(signOut: SignOutEnd | null) {
  usePlayStore.setState({ signOut });
}
