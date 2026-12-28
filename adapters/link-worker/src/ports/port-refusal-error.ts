import type { PortFailure } from './types';

export class PortRefusalError extends Error {
  override name = 'PortRefusalError';

  readonly why: PortFailure;

  constructor(why: PortFailure) {
    super(`Port call ${why}`);

    this.why = why;
  }
}
