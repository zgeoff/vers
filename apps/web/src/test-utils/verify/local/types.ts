export type StackServiceName = 'accounts' | 'features' | 'game' | 'keys' | 'replay';

export interface StackPorts {
  readonly web: number;
  readonly resend: number;
  readonly umami: number;
  readonly services: Readonly<Record<StackServiceName, number>>;
}

export interface StackChild {
  readonly name: string;
  readonly command: ReadonlyArray<string>;
  readonly env: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly healthURL: string;
}

export interface StackKeyPair {
  readonly privateKey: string;
  readonly publicKey: string;
}

export interface StackKeys {
  readonly features: StackKeyPair;
  readonly game: StackKeyPair;
  readonly player: StackKeyPair;
  readonly web: StackKeyPair;
  readonly yes: StackKeyPair;
  readonly lootRoot: string;
}
