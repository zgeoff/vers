import type { DeviceName, DeviceView } from '../types';

// the play of one moment: what the devices show, and how much play is kept so far
export interface PlayMoment {
  readonly atMs: number;
  readonly devices: Readonly<Record<DeviceName, DeviceView>>;
  readonly keptPlayMs: number;
  readonly lostFights: number;
}

// a fight seen running, which goes on earning until the player ends it, whether or not the tab stays
// open
export interface RunningFight {
  readonly atMs: number;
  readonly device: DeviceName;
  readonly keptPlayMs: number;
  readonly lostFights: number;
  readonly reopenings: number;
}
