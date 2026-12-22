import type { RouterContract } from '@orpc/contract';
import { ProcedureContract, getRouterContract } from '@orpc/contract';
import { getOpenAPIMeta } from '@orpc/openapi';

export function makeIsRetryable(
  contract: RouterContract,
): (path: ReadonlyArray<string>) => boolean {
  return (path) => {
    const procedure = getRouterContract(contract, path);

    if (!(procedure instanceof ProcedureContract)) {
      return false;
    }

    const method = getOpenAPIMeta(procedure)?.method;

    return method === 'GET' || method === 'HEAD';
  };
}
