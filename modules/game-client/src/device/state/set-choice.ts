import type { AvatarChoice } from '../types';
import { usePlayStore } from './use-play-store';

export function setChoice(choice: AvatarChoice) {
  usePlayStore.setState({ choice });
}
