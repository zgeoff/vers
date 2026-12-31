import type { ShownStatus } from '@vers/device-contract';
import { usePlayStore } from './use-play-store';

export function setDeviceStatus(status: ShownStatus) {
  usePlayStore.setState({ status });
}
