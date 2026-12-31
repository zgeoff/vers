import type { DeviceRefusal } from '../types';
import { usePlayStore } from './use-play-store';

export function setChoiceRefusal(choiceRefusal: DeviceRefusal | null) {
  usePlayStore.setState({ choiceRefusal });
}
