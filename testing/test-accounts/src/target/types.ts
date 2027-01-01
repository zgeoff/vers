export interface HostTarget {
  readonly host: string;
  readonly isLoopback: boolean;
  readonly protocol: string;
}
