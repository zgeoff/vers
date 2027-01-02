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
  readonly deployAfter?: ReadonlyArray<string>;

  // the build args that the images job in main.yml bakes into the image, which the env checks count as covered
  readonly buildArgsFromEnv?: ReadonlyArray<string>;
  readonly probes?: ReadonlyArray<Probe>;
}

export type DeployTrigger =
  | { readonly kind: 'turbo-affected'; readonly pkg: string }
  | { readonly kind: 'paths'; readonly globs: ReadonlyArray<string> };

export type Probe = HTTPProbe | LighthouseProbe;

interface HTTPProbe {
  readonly kind: 'http';
  readonly url: string;
  readonly expectStatus: number;

  // a GET when unset
  readonly method?: 'POST';
}

export interface LighthouseProbe {
  readonly kind: 'lighthouse';
  readonly url: string;
  readonly minPerformanceScore: number;
}

// the release that a rollback returns to
export interface AppRelease {
  readonly gitSHA: string;
  readonly image: string;
}

export interface AppState {
  readonly machines: ReadonlyArray<AppMachine>;
  readonly deployedSHA: string | null;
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

export interface MachineSweepTarget {
  readonly id: string;
  readonly image: string | null;
}

export type MachineCountAction =
  | { readonly kind: 'start'; readonly machineID: string }
  | { readonly kind: 'stop'; readonly machineID: string }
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

interface AllocateFlycastIPAction {
  readonly kind: 'allocate-flycast-ip';
  readonly app: string;
}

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
