import { createDevice } from '../create-device';
import type { Device } from '../types';
import type { OneGamePorts } from './types';

export function createOneGameDevice(ports: OneGamePorts): Device {
  return createDevice({ ...ports, openGame: () => ports.game });
}
