import {
  endAppSessionInputSchema,
  readTokenInputSchema,
  signYesInputSchema,
  swapAppCodeInputSchema,
} from '@vers/accounts-contract';
import { match } from 'ts-pattern';
import type { PlayerAccounts } from '../types';
import { parseJSONObject } from './parse-json-object';
import { readBoundedBody } from './read-bounded-body';
import { recordRefusedOrigin } from './record-refused-origin';

interface AccountCallsConfig {
  // the site's own address, which a browser sends as the origin of each of its pages' calls
  readonly address: string;
  readonly accounts: PlayerAccounts;
  readonly readCookieToken: (request: Request) => Promise<string | undefined>;
}

export function makeAccountCalls(config: AccountCallsConfig) {
  return (request: Request, next: () => Promise<Response>): Promise<Response> => {
    const path = new URL(request.url).pathname;

    if (!path.startsWith('/api/accounts/')) {
      return next();
    }

    if (request.method !== 'POST') {
      return Promise.resolve(buildAnswer(405));
    }

    return match(path)
      .with('/api/accounts/readToken', () => answerReadToken(request, config))
      .with('/api/accounts/signYes', () => answerSignYes(request, config))
      .with('/api/accounts/swapAppCode', () => answerSwapAppCode(request, config))
      .with('/api/accounts/endAppSession', () => answerEndAppSession(request, config))
      .otherwise(() => Promise.resolve(buildAnswer(404)));
  };
}

function buildAnswer(status: number, body?: object): Response {
  const init = { status, headers: { 'cache-control': 'no-store' } };

  return body === undefined ? new Response(null, init) : Response.json(body, init);
}

function answerReadToken(request: Request, config: AccountCallsConfig): Promise<Response> {
  return answerWithSession(request, config, 0, async (refreshToken) => {
    const use = new URL(request.url).searchParams.get('use');

    const input = readTokenInputSchema.safeParse({ refreshToken, use });

    if (!input.success) {
      return buildAnswer(400);
    }

    const answer = await config.accounts.readToken(input.data);

    return buildReply(answer);
  });
}

async function answerWithSession(
  request: Request,
  config: AccountCallsConfig,
  maxBytes: number,
  answer: (refreshToken: string, body: string) => Promise<Response>,
): Promise<Response> {
  const session = await readSessionToken(request, config);

  if (session.kind === 'refused') {
    return buildAnswer(403);
  }

  const body = await readBoundedBody(request, maxBytes);

  if (body === null) {
    return buildAnswer(413);
  }

  if (session.refreshToken === undefined) {
    return buildAnswer(200, { kind: 'signed-out' });
  }

  return answer(session.refreshToken, body);
}

type SessionToken =
  | { readonly kind: 'refused' }
  | { readonly kind: 'session'; readonly refreshToken: string | undefined };

// A browser adds the cookie to another site's request by itself, and can't add this header. So a
// request with the header and no cookie comes from the desktop app, and needs no origin.
async function readSessionToken(
  request: Request,
  config: AccountCallsConfig,
): Promise<SessionToken> {
  if (!request.headers.has('cookie')) {
    return { kind: 'session', refreshToken: findBearerToken(request) };
  }

  if (request.headers.get('origin') !== new URL(config.address).origin) {
    recordRefusedOrigin();

    return { kind: 'refused' };
  }

  return { kind: 'session', refreshToken: await config.readCookieToken(request) };
}

function findBearerToken(request: Request): string | undefined {
  const header = request.headers.get('authorization') ?? '';

  return /^Bearer (?<token>\S+)$/u.exec(header)?.groups?.['token'];
}

interface Reply {
  readonly kind: string;
}

function buildReply(answer: Reply): Response {
  return answer.kind === 'unknown' ? buildAnswer(503) : buildAnswer(200, answer);
}

const SIGN_YES_MAX_BYTES = 128 * 1024;

function answerSignYes(request: Request, config: AccountCallsConfig): Promise<Response> {
  return answerWithSession(request, config, SIGN_YES_MAX_BYTES, async (refreshToken, body) => {
    const input = signYesInputSchema.safeParse({ ...parseJSONObject(body), refreshToken });

    if (!input.success) {
      return buildAnswer(400);
    }

    const answer = await config.accounts.signYes(input.data);

    return buildReply(answer);
  });
}

const SWAP_MAX_BYTES = 4 * 1024;

// the app has no session yet, so its code and its secret are all that say who asks
async function answerSwapAppCode(request: Request, config: AccountCallsConfig): Promise<Response> {
  const body = await readBoundedBody(request, SWAP_MAX_BYTES);

  if (body === null) {
    return buildAnswer(413);
  }

  const input = swapAppCodeInputSchema.safeParse(parseJSONObject(body));

  if (!input.success) {
    return buildAnswer(400);
  }

  const answer = await config.accounts.swapAppCode(input.data);

  return buildReply(answer);
}

// for the app alone, whose session no cookie holds
async function answerEndAppSession(
  request: Request,
  config: AccountCallsConfig,
): Promise<Response> {
  if (request.headers.has('cookie')) {
    recordRefusedOrigin();

    return buildAnswer(403);
  }

  const body = await readBoundedBody(request, 0);

  if (body === null) {
    return buildAnswer(413);
  }

  const input = endAppSessionInputSchema.safeParse({ refreshToken: findBearerToken(request) });

  if (!input.success) {
    return buildAnswer(400);
  }

  const answer = await config.accounts.endAppSession(input.data);

  return buildReply(answer);
}
