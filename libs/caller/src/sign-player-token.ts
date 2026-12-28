import { SignJWT } from 'jose';

interface Session {
  accountID: string;
  sessionID: string;
  nowMs: number;
}

interface SigningKey {
  id: string;
  privateKey: CryptoKey;
}

export function signPlayerToken(session: Session, key: SigningKey) {
  const now = Math.floor(session.nowMs / 1000);

  return new SignJWT({ sid: session.sessionID })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT', kid: key.id })
    .setSubject(session.accountID)
    .setIssuer('accounts')
    .setAudience(['features', 'game'])
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(key.privateKey);
}
