import type { SimVersionRow, UpsertSimVersionInput } from '@vers/sim-registry';

export interface DeployManifest {
  readonly apps: ReadonlyArray<DeployTarget>;
}

type Exposure = 'public' | 'flycast';

export interface DeployTarget {
  readonly app: string;
  readonly configDir: string;
  readonly dockerfile?: string;
  readonly exposure: Exposure;
  readonly trigger: DeployTrigger;

  // the app runs exactly one machine, which Fly never stops
  readonly alwaysOn?: true;

  // when one run ships both, this app's leg waits until the named app runs the run's commit
  readonly deployAfter?: string;

  // the build args that the images job in main.yml bakes into the image, which the env checks count as covered
  readonly buildArgsFromEnv?: ReadonlyArray<string>;
  readonly probes?: ReadonlyArray<Probe>;
  readonly scheduledMachines?: ReadonlyArray<ScheduledMachine>;
  readonly sharedSecrets?: ReadonlyArray<string>;

  readonly simVersionProvider?: SimVersionProvider;
}

interface SimVersionProvider {
  readonly region: string;
  readonly retentionDays: number;
}

export interface ScheduledMachine {
  readonly name: string;
  readonly command: ReadonlyArray<string>;
  readonly schedule: 'hourly' | 'daily' | 'weekly' | 'monthly';
  readonly region?: string;
  readonly env?: Readonly<Record<string, string>>;
}

export type DeployTrigger =
  | { readonly kind: 'turbo-affected'; readonly pkg: string }
  | { readonly kind: 'paths'; readonly globs: ReadonlyArray<string> };

export type Probe = HTTPProbe | JSONPostProbe | LighthouseProbe;

interface HTTPProbe {
  readonly kind: 'http';
  readonly url: string;
  readonly expectStatus: number;
}

interface JSONPostProbe {
  readonly kind: 'json-post';
  readonly url: string;
  readonly body: unknown;
  readonly expect: (body: unknown) => boolean;
}

export interface LighthouseProbe {
  readonly kind: 'lighthouse';
  readonly url: string;
  readonly minPerformanceScore: number;
}

export interface AppState {
  readonly machines: ReadonlyArray<AppMachine>;
  readonly scheduledMachines: ReadonlyArray<ScheduledMachineState>;
  readonly deployedSHA: string | null;
  readonly serviceImage: string | null;
}

export interface AppMachine {
  readonly id: string;
  readonly state: string;
  readonly gitSHA: string | null;
  readonly image: string | null;
  readonly checks?: ReadonlyArray<MachineCheck>;
}

interface MachineCheck {
  readonly name: string;
  readonly status: string;
}

export interface ScheduledMachineState {
  readonly id: string;
  readonly name: string;
  readonly image: string;
}

export interface MachineSweepTarget {
  readonly id: string;
  readonly image: string | null;
}

export type AlwaysOnAction =
  | { readonly kind: 'start'; readonly machineID: string }
  | { readonly kind: 'stop'; readonly machineID: string }
  | { readonly kind: 'destroy'; readonly machineID: string };

export type ScheduledMachineAction =
  | { readonly kind: 'create'; readonly machine: ScheduledMachine; readonly image: string }
  | {
      readonly kind: 'update-image';
      readonly machineID: string;
      readonly image: string;
      readonly machine: ScheduledMachine;
    }
  | { readonly kind: 'destroy'; readonly machineID: string };

export interface ChangeSet {
  readonly affectedPkgs: ReadonlyArray<string>;
  readonly changedPaths: ReadonlyArray<string>;
}

export type CommitRelation = 'missing' | 'same' | 'ancestor' | 'descendant' | 'diverged';

export interface IgnorePattern {
  readonly glob: string;
  readonly negated: boolean;
}

export interface FleetImage {
  readonly repository: string;

  // null when the fleet was deployed by digest, or its machines disagree on the tag
  readonly tag: string | null;
  readonly digest: string;
}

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

interface AllocateFlycastIPAction {
  readonly kind: 'allocate-flycast-ip';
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
  | AllocateFlycastIPAction
  | RunProviderMachineAction
  | ReplaceProviderMachineAction
  | UpsertRegistryRowAction;

export interface AppIP {
  readonly address: string;
  readonly type: 'private' | 'public';
}

export interface IPPostureEntry {
  readonly app: string;
  readonly exposure: Exposure;
  readonly ips: ReadonlyArray<AppIP>;
}

export type IPPostureAction = AllocateFlycastIPAction;

export interface IPPosturePlan {
  readonly actions: ReadonlyArray<IPPostureAction>;
  readonly violations: ReadonlyArray<string>;
}

export interface FlySecret {
  readonly name: string;
  readonly digest: string;
}

export interface SharedSecretHolder {
  readonly app: string;
  readonly sharedSecrets: ReadonlyArray<string>;
  readonly secrets: ReadonlyArray<FlySecret>;
}
