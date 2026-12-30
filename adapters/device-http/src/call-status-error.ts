export class CallStatusError extends Error {
  override name = 'CallStatusError';

  readonly status: number;

  constructor(status: number) {
    super(`the call got status ${status}`);

    this.status = status;
  }
}
