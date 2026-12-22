import type { ErrorMap } from '@orpc/contract';
import type { ERROR_STATUS_MAP } from './error-status-map';

type MappedErrorMap<T extends ErrorMap> = {
  [K in keyof T]: K extends keyof typeof ERROR_STATUS_MAP ? T[K] & { status?: never } : never;
};

export function defineErrors<const T extends ErrorMap>(
  errors: Readonly<T & NoInfer<MappedErrorMap<T>>>,
): T {
  return errors;
}
