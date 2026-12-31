export type StackServiceName = 'accounts' | 'activity' | 'avatar' | 'keys' | 'replay';

export interface StackPorts {
  readonly web: number;
  readonly resend: number;
  readonly umami: number;
  readonly services: Readonly<Record<StackServiceName, number>>;
}
