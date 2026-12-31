import { hexToBytes } from '@noble/hashes/utils.js';
import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { buildRPCLink } from '@vers/contract-base';
import type { keysContract } from '@vers/contract-keys';
import { createServiceToken } from '@vers/service-auth';
import { makeTracingInterceptor, sendLinkRequest } from '@vers/service-utils/orpc';
import type { CryptoKey } from 'jose';

interface ReadAvatarRollKeyDeps {
  readonly keysServiceURL: string;
  readonly privateKey: CryptoKey;

  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

interface ReadAvatarRollKeyInput {
  readonly avatarID: string;
  readonly keyVersion: number;
}

export async function readAvatarRollKey(
  deps: Readonly<ReadAvatarRollKeyDeps>,
  input: Readonly<ReadAvatarRollKeyInput>,
): Promise<Uint8Array> {
  const token = await createServiceToken({
    audience: 'keys',
    issuer: 'service-replay',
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

  const result = await client.deriveAvatarKey(
    { avatarID: input.avatarID, keyVersion: input.keyVersion, population: 'trade' },
    { signal: buildDispatchSignal(deps) },
  );

  return hexToBytes(result.key);
}

const DEFAULT_KEYS_DISPATCH_TIMEOUT_MS = 10_000;

function buildDispatchSignal(deps: Readonly<ReadAvatarRollKeyDeps>): AbortSignal {
  const timeout = AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_KEYS_DISPATCH_TIMEOUT_MS);

  return deps.signal === undefined ? timeout : AbortSignal.any([deps.signal, timeout]);
}
