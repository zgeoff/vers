import { ROTATION_GRACE_DURATION } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { match } from 'ts-pattern';
import { queries } from '../../tables/queries';
import { classifyLostRotation } from '../classify-lost-rotation';
import { classifyRefresh } from '../classify-refresh';
import { ACCESS_TOKEN_DURATION } from '../constants';
import { createJWT } from '../create-jwt';
import { recordRotationGraceReply } from '../metrics/record-rotation-grace-reply';
import type {
  EmptyErrorPayload,
  RefreshDecision,
  RefreshSessionState,
  SessionSigningDeps,
} from '../types';

interface RefreshTokensOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
    readonly REFRESH_TOKEN_REUSED: (payload: EmptyErrorPayload) => Error;
    readonly SESSION_EXPIRED: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string; readonly refreshToken: string };
}

interface RefreshedTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
}

interface RefreshTokensDeps extends SessionSigningDeps {
  readonly now: () => Date;
}

interface RefreshCall {
  readonly deps: RefreshTokensDeps;
  readonly file: SQLiteFile;
  readonly opts: RefreshTokensOpts;
}

export async function refreshTokens(
  file: SQLiteFile,
  deps: RefreshTokensDeps,
  opts: RefreshTokensOpts,
): Promise<RefreshedTokens> {
  const call: RefreshCall = { deps, file, opts };
  const now = deps.now();
  const decision = classifyRefresh(readRefreshState(call), opts.input.refreshToken, now);

  if (decision.kind !== 'rotate') {
    return applyRefreshDecision(call, decision, now);
  }

  const rotated = await rotateRefreshToken(call, decision, now);

  if (rotated !== null) {
    return rotated;
  }

  const raceNow = deps.now();

  return applyRefreshDecision(
    call,
    classifyLostRotation(readRefreshState(call), opts.input.refreshToken, raceNow),
    raceNow,
  );
}

function readRefreshState(call: RefreshCall): RefreshSessionState | undefined {
  const [row] = call.file.read(
    queries.selectFrom('accounts_sessions').selectAll().where('id', '=', call.opts.input.id),
  );

  return (
    row && {
      createdAt: new Date(row.created_at_ms),
      expiresAt: new Date(row.expires_at_ms),
      previousRefreshToken: row.previous_refresh_token,
      refreshToken: row.refresh_token,
      rotationGraceUntil:
        row.rotation_grace_until_ms === null ? null : new Date(row.rotation_grace_until_ms),
      userId: row.user_id,
    }
  );
}

function applyRefreshDecision(
  call: RefreshCall,
  decision: Exclude<RefreshDecision, { kind: 'rotate' }>,
  now: Date,
): Promise<RefreshedTokens> {
  return match(decision)
    .with({ kind: 'missing' }, { kind: 'mismatch' }, () => {
      throw call.opts.errors.NOT_FOUND({ data: {} });
    })
    .with({ kind: 'expired' }, () => {
      removeSessionRow(call);
      throw call.opts.errors.SESSION_EXPIRED({ data: {} });
    })
    .with({ kind: 'reuse' }, () => {
      removeSessionRow(call);
      throw call.opts.errors.REFRESH_TOKEN_REUSED({ data: {} });
    })
    .with({ kind: 'grace' }, async (grace) => {
      const tokens = await signAccessToken(call, grace, now);

      recordRotationGraceReply();

      return tokens;
    })
    .with({ kind: 'renew' }, (renew) => signAccessToken(call, renew, now))
    .exhaustive();
}

function removeSessionRow(call: RefreshCall): void {
  call.file.run((tx) => {
    tx.all(queries.deleteFrom('accounts_sessions').where('id', '=', call.opts.input.id));
  });
}

type KeptRefreshToken = Extract<RefreshDecision, { kind: 'grace' | 'renew' }>;

async function signAccessToken(
  call: RefreshCall,
  kept: KeptRefreshToken,
  now: Date,
): Promise<RefreshedTokens> {
  const accessToken = await createJWT({
    apiIdentifier: call.deps.apiIdentifier,
    expiresAt: new Date(now.getTime() + ACCESS_TOKEN_DURATION),
    keyID: call.deps.keyID,
    signingKey: call.deps.signingKey,
    userID: kept.userID,
  });

  return { accessToken, refreshToken: kept.refreshToken };
}

async function rotateRefreshToken(
  call: RefreshCall,
  rotate: Extract<RefreshDecision, { kind: 'rotate' }>,
  now: Date,
): Promise<null | RefreshedTokens> {
  const accessTokenExpiresAt = new Date(now.getTime() + ACCESS_TOKEN_DURATION);

  const [refreshToken, accessToken] = await Promise.all([
    createJWT({
      apiIdentifier: call.deps.apiIdentifier,
      expiresAt: rotate.expiresAt,
      keyID: call.deps.keyID,
      signingKey: call.deps.signingKey,
      userID: rotate.userID,
    }),
    createJWT({
      apiIdentifier: call.deps.apiIdentifier,
      expiresAt: accessTokenExpiresAt,
      keyID: call.deps.keyID,
      signingKey: call.deps.signingKey,
      userID: rotate.userID,
    }),
  ]);

  const nowMs = call.deps.now().getTime();

  const updated = call.file.run((tx) =>
    tx.all(
      queries
        .updateTable('accounts_sessions')
        .set({
          previous_refresh_token: rotate.refreshToken,
          refresh_token: refreshToken,
          rotation_grace_until_ms: nowMs + ROTATION_GRACE_DURATION,
          updated_at_ms: nowMs,
        })
        .where('id', '=', call.opts.input.id)
        .where('refresh_token', '=', rotate.refreshToken)
        .returning('id'),
    ),
  );

  return updated.length === 0 ? null : { accessToken, refreshToken };
}
