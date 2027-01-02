import type { GameClient, LinksWrite, PlayPoint, PlayPorts, RulesFiles } from '@vers/device';
import type { Proof } from '@vers/play/contract';

export type DeviceName = 'laptop' | 'phone';

// an online world runs the services, and an offline one runs the game that a browser holds
export type WorldKind = 'offline' | 'online';

// one save of a device's play, in the order that all the devices made theirs
export interface SavedCommit {
  readonly device: DeviceName;
  readonly from: PlayPoint;
  readonly write: LinksWrite;
}

interface Fight {
  entry: { role: string; id: string };
}

type Hook<K extends 'deliver' | 'leaveDevice' | 'openAvatar' | 'takeDevice'> = (
  input: Parameters<GameClient[K]>[0],
  send: () => ReturnType<GameClient[K]>,
) => ReturnType<GameClient[K]>;

// where services that run as processes keep their files, and the clock that they share
export interface ProcessHome {
  readonly folder: string;
  readonly clockPath: string;
  readonly seed: number;

  // the clock waits for this work before it moves on
  readonly track: (work: Promise<void>) => void;
}

// The features that run, and how many times each name has lost one. Each start of the features
// service reads it again, so a test removes a feature here and then restarts the service.
export interface Registration {
  names: ReadonlyArray<string>;
  removals: Readonly<Record<string, number>>;
}

export interface Controls {
  // online when nothing says so
  kind?: WorldKind;
  fightsAtOnce?: number;

  // runs each service as a process on a file of its own
  hasProcesses?: boolean;

  // every registered feature runs when nothing says so
  registration?: Registration | undefined;

  // a run that jumps minutes ahead would time out each call in flight, so a test asks for them
  hasDeadlines?: boolean;
  beforeCloseReply?: (service: 'keys' | 'replay', id: string, kind: string) => Promise<void>;
  beforeCall?: (call: string) => Promise<void>;
  takeDevice?: Hook<'takeDevice'>;
  deliver?: Hook<'deliver'>;
  leaveDevice?: Hook<'leaveDevice'>;
  openAvatar?: Hook<'openAvatar'>;
  replay?: (
    fight: Fight,
    play: () => Promise<Response>,
  ) => Promise<Response | Proof> | Response | Proof;
  report?: PlayPorts['faults']['recordFault'];
  load?: (load: () => ReturnType<RulesFiles['load']>) => ReturnType<RulesFiles['load']>;
}
