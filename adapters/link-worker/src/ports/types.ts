export interface PortRequest {
  readonly kind: 'call';
  readonly id: number;
  readonly name: string;
  readonly args: ReadonlyArray<unknown>;
}

export type PortFailure = 'failed' | 'not-found' | 'refused' | 'unauthorized';

export type PortReply =
  | { readonly kind: 'answered'; readonly id: number; readonly answer: unknown }
  | { readonly kind: 'failed'; readonly id: number; readonly why: PortFailure };

export type SendPortCall = (
  name: string,
  args: ReadonlyArray<unknown>,
) => Promise<PortReply | { readonly kind: 'no-reply' }>;
