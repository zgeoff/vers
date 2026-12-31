import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AccountsContract } from '@vers/accounts-contract';
import { createPlayerAccountsClient } from '@vers/accounts-http';
import type { TokenUse } from '@vers/caller';
import { createServiceToken, resolveTestServiceKeyPair } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';

interface Session {
  readonly accountID: string;
  readonly sessionID: string;
  readonly refreshToken: string;
}

// the real accounts service as a process of its own, called the way the web server calls it
export async function startAccounts(gameKey: string) {
  const player = await createKeys();
  const yes = await createKeys();
  const web = await createKeys();
  const edge = await resolveTestServiceKeyPair();
  const users = await generateKeyPair('RS256', { extractable: true });

  const services = {
    game: [gameKey],
    web: [web.publicKey],
    features: [],
    operator: [],
    release: [],
  };

  const directory = mkdtempSync(join(tmpdir(), 'vers-accounts-'));
  const port = reservePort();
  const url = `http://127.0.0.1:${port}`;

  const child = Bun.spawn(
    [
      process.execPath,
      '--no-env-file',
      resolve(import.meta.dir, '../../../../services/accounts/src/serve.ts'),
    ],
    {
      env: {
        PORT: String(port),
        LOG_LEVEL: 'warn',
        FILE: join(directory, 'accounts.db'),
        API_IDENTIFIER: 'foundation',
        EMAIL_FROM: 'game@vers.test',
        RESEND_API_KEY: 'unused',
        SERVICE_AUTH_JWKS: edge.jwksJSON,
        JWT_SIGNING_PRIVKEY: await exportPKCS8(users.privateKey),
        PLAYER_TOKEN_SIGNING_KEY: player.privateKey,
        YES_SIGNING_KEY: yes.privateKey,
        PUBLIC_KEYS: JSON.stringify({ players: [], yeses: [], services }),
      },
      cwd: directory,
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'inherit',
    },
  );

  const stop = async () => {
    child.kill('SIGTERM');

    await child.exited;

    rmSync(directory, { recursive: true, force: true });
  };

  try {
    await waitFor(async () => {
      const response = await fetch(new URL('/health', url));

      assert.ok(response.ok);
    });

    // another program that took the port first would answer in its place
    assert.equal(child.exitCode, null);
  } catch (error) {
    await stop();

    throw error;
  }

  const playerCalls = createPlayerAccountsClient({
    from: 'web',
    origin: url,
    privateKey: web.privateKey,
    clock: systemClock,
    send: (request, timeoutMs) => fetch(request, { signal: AbortSignal.timeout(timeoutMs) }),
    readTrace: () => {},
  });

  const createClient = async (actingUserID?: string) => {
    const token = await createServiceToken({
      audience: 'service-accounts',
      privateKey: edge.privateKey,
      ...(actingUserID !== undefined && { actingUserID }),
    });

    return buildRPCTestClient<AccountsContract>({ handle: fetch }, { token, url: `${url}/rpc` });
  };

  const createAccount = async (username: string) => {
    const client = await createClient();

    return client.user.createUser({
      email: `${username}@vers.test`,
      name: username,
      password: 'password123',
      username,
    });
  };

  type Account = Awaited<ReturnType<typeof createAccount>>;

  // ends every other session of the account, as "sign in here" does on the login page
  const startSession = async (account: Account): Promise<Session> => {
    const client = await createClient();

    const session = await client.session.createSession({
      ipAddress: '127.0.0.1',
      passwordVersion: account.passwordVersion,
      userID: account.id,
    });

    const verified = await client.session.verifySession({ id: session.id });

    return {
      accountID: account.id,
      sessionID: session.id,
      refreshToken: verified.refreshToken,
    };
  };

  const endSession = async (session: Session) => {
    const client = await createClient(session.accountID);

    await client.session.deleteSession({ id: session.sessionID });
  };

  const createToken = async (session: Session, use: TokenUse) => {
    const answer = await playerCalls.readToken({ refreshToken: session.refreshToken, use });

    assert.ok(answer.kind === 'token');
    assert.equal(answer.accountID, session.accountID);

    return answer.token;
  };

  return {
    url,
    publicKeys: { players: [player.publicKey], yeses: [yes.publicKey] },
    createAccount,
    startSession,
    endSession,
    createToken,
    readToken: playerCalls.readToken,
    signYes: playerCalls.signYes,
    stop,
  };
}

async function createKeys() {
  const pair = await generateKeyPair('Ed25519', { extractable: true });

  return {
    privateKey: await exportPKCS8(pair.privateKey),
    publicKey: await exportSPKI(pair.publicKey),
  };
}

function reservePort() {
  const listener = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const port = listener.port;

  listener.stop(true);

  return port;
}
