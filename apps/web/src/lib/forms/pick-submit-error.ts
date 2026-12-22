import { GENERIC_SUBMIT_ERROR, TOO_MANY_TRIES_ERROR } from './constants';

export function pickSubmitError(failure: unknown): string {
  return failure instanceof Response && failure.status === 429
    ? TOO_MANY_TRIES_ERROR
    : GENERIC_SUBMIT_ERROR;
}
