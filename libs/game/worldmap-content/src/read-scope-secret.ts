import { hexToBytes } from '@noble/hashes/utils.js';
import { createORPCClient, isDefinedError, safe } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { buildRPCLink } from '@vers/contract-base';
import type { SecretRef, keysContract } from '@vers/contract-keys';
import { createServiceToken } from '@vers/service-auth';
import type { TokenIssuer } from '@vers/service-auth';
import { makeTracingInterceptor, sendLinkRequest } from '@vers/service-utils/orpc';
import type { CryptoKey } from 'jose';

interface ReadScopeSecretDeps {
  readonly issuer: TokenIssuer;
  readonly keysServiceURL: string;
  readonly privateKey: CryptoKey;

  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

interface ReadScopeSecretInput {
  readonly avatarID: string;
  readonly secretRef: SecretRef;
  readonly secretVersion: number;
}

export async function readScopeSecret(
  deps: Readonly<ReadScopeSecretDeps>,
  input: Readonly<ReadScopeSecretInput>,
): Promise<Uint8Array> {
  const token = await createServiceToken({
    audience: 'keys',
    issuer: deps.issuer,
    privateKey: deps.privateKey,
  });

  const client: RouterContractClient<typeof keysContract> = createORPCClient(
    buildRPCLink({
      transportInterceptors: [makeTracingInterceptor()],
      fetch: sendLinkRequest,
      headers: { authorization: `Bearer ${token}` },
      origin: deps.keysServiceURL,
      url: '/rpc',
    }),
  );

  const [error, result] = await safe(
    client.deriveScopeSecret(
      {
        avatarID: input.avatarID,
        secretRef: input.secretRef,
        secretVersion: input.secretVersion,
      },
      { signal: buildDispatchSignal(deps) },
    ),
  );

  if (error === null) {
    return hexToBytes(result.secret);
  }

  if (isDefinedError(error) && error.code === 'NOT_FOUND') {
    throw new Error(
      `keys service has no root for secretRef "${input.secretRef}" version ${input.secretVersion}`,
    );
  }

  throw error;
}

const DEFAULT_KEYS_DISPATCH_TIMEOUT_MS = 10_000;

function buildDispatchSignal(deps: Readonly<ReadScopeSecretDeps>): AbortSignal {
  const timeout = AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_KEYS_DISPATCH_TIMEOUT_MS);

  return deps.signal === undefined ? timeout : AbortSignal.any([deps.signal, timeout]);
}
