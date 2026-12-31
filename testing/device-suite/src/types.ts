import type { ShownItem } from '@vers/device-contract';
import type { DeviceLink } from '@vers/link-worker';
import type { z } from 'zod';
import type { controlSchema } from './device-side/control-schema';

export type Control = Readonly<z.output<typeof controlSchema>>;

// the calls that a screen has, whatever runs behind them
export interface PageDevice extends Omit<DeviceLink, 'server' | 'watch'> {
  readonly server: Pick<DeviceLink['server'], 'renameAvatar'>;
  readonly startWatch: (avatarID: string) => Promise<void>;

  // each item of the watch so far
  readonly readItems: () => Promise<ReadonlyArray<ShownItem>>;
}

export interface TestPage extends PageDevice {
  readonly close: () => Promise<void>;
}

export interface SavedRow {
  readonly table: string;
  readonly id: ReadonlyArray<number | string>;
  readonly value: unknown;
}

// the save itself, read and changed while no device runs
export interface SaveCalls {
  readonly signInAs: (accountID: string | null) => Promise<void>;
  readonly readRows: () => Promise<ReadonlyArray<SavedRow>>;
  readonly writeRow: (row: SavedRow) => Promise<void>;
  readonly eraseStorage: () => Promise<void>;
}

// One install: a browser's profile, or a folder on the disk.
export interface DeviceHome extends SaveCalls {
  // null for a browser, which keeps its own files
  readonly folder: string | null;

  // starts the device with its first page. A page of another build brings a device of its own
  readonly openPage: (build?: number) => Promise<TestPage>;

  // ends the device at once, with whatever it was doing, and its pages with it
  readonly kill: () => Promise<void>;

  // the device is in the middle of the save that a test named, and dies there
  readonly waitForDeath: () => Promise<void>;
  readonly stop: () => Promise<void>;
}
