import { createDeviceHost } from '../screens/create-device-host';
import type { DeviceHost } from '../screens/create-device-host';
import type { OneGamePorts } from './types';

export function createOneGameHost(ports: Omit<OneGamePorts, 'screens'>): DeviceHost {
  return createDeviceHost({ ...ports, openGame: () => ports.game });
}
