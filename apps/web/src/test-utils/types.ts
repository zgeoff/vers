export interface E2EOptions {
  readonly codeSource: 'mock' | 'stack';
  readonly mockAccountsURL: string | undefined;
  readonly resendStubURL: string | undefined;
}

export interface MockActivityOptions {
  readonly mockActivityURL: string | undefined;
}
