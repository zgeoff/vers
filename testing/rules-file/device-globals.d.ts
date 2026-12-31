declare function structuredClone<T>(value: T): T;

interface ListenerOptions {
  readonly once?: boolean;
}

interface AbortSignal {
  readonly aborted: boolean;
  readonly addEventListener: (
    type: 'abort',
    listener: () => void,
    options?: ListenerOptions,
  ) => void;
  readonly removeEventListener: (type: 'abort', listener: () => void) => void;
}

interface CryptoKey {
  readonly type: string;
}

interface RequestHeaders {
  readonly get: (name: string) => string | null;
}

interface Request {
  readonly headers: RequestHeaders;
}
