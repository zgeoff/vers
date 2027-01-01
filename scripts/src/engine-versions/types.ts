import type { SimVersionRow, UpsertSimVersionInput } from '@vers/sim-registry';
import type { FleetImage, IPPostureAction } from '../deploy/types';

export interface SimVersionActionInput {
  readonly bunVersion: string;

  // the registry's current version, undefined while the registry holds no active one
  readonly currentEngineHash: string | undefined;

  readonly engineHash: string;
  readonly fleetImage: FleetImage | null;
  readonly maxContentVersion: string;
  readonly providerAppExists: boolean;
  readonly providerMachineExists: boolean;
  readonly providerMachineID: string | null;
  readonly providerMachineImageDigest: string | null;
  readonly providerMachineRegion: string | null;
  readonly providerMachineState: string | null;
  readonly region: string;
  readonly registryRow: SimVersionRow | undefined;
  readonly retentionDays: number;
}

export interface ProviderAppState {
  readonly exists: boolean;
  readonly hasMachine: boolean;
  readonly machineID: string | null;
  readonly machineImageDigest: string | null;
  readonly machineRegion: string | null;
  readonly machineState: string | null;
}

interface CreateProviderAppAction {
  readonly kind: 'create-provider-app';
  readonly app: string;
}

interface RunProviderMachineAction {
  readonly kind: 'run-provider-machine';
  readonly app: string;
  readonly image: string;
  readonly region: string;
}

interface ReplaceProviderMachineAction {
  readonly kind: 'replace-provider-machine';
  readonly app: string;
  readonly machineID: string;
  readonly image: string;
  readonly region: string;
}

interface UpsertRegistryRowAction {
  readonly kind: 'upsert-registry-row';
  readonly input: UpsertSimVersionInput;
}

export type SimVersionAction =
  | CreateProviderAppAction
  | IPPostureAction
  | RunProviderMachineAction
  | ReplaceProviderMachineAction
  | UpsertRegistryRowAction;
