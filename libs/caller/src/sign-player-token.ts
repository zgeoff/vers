import { SignJWT } from 'jose';
import { ACCOUNT_TOKEN_AUDIENCE, ACCOUNT_TOKEN_SECONDS, PLAY_TOKEN_SECONDS } from './constants';
import type { TokenUse } from './types';

interface TokenRequest {
  accountID: string;
  sessionID: string;
  use: TokenUse;
  nowMs: number;
}

interface SigningKey {
  id: string;
  privateKey: CryptoKey;
}

export function signPlayerToken(request: TokenRequest, key: SigningKey) {
  const now = Math.floor(request.nowMs / 1000);
  const isPlay = request.use === 'play';
  const audience = isPlay ? ['features', 'game'] : ACCOUNT_TOKEN_AUDIENCE;
  const seconds = isPlay ? PLAY_TOKEN_SECONDS : ACCOUNT_TOKEN_SECONDS;

  return new SignJWT({ sid: request.sessionID, ...(isPlay ? {} : { call: request.use }) })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT', kid: key.id })
    .setSubject(request.accountID)
    .setIssuer('accounts')
    .setAudience(audience)
    .setIssuedAt(now)
    .setExpirationTime(now + seconds)
    .sign(key.privateKey);
}
