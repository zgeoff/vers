import * as jose from 'jose';
import { exportSigningKeySet } from './export-signing-key-set';
import type { UserKeys } from './types';

interface KeySettings {
  readonly JWT_SIGNING_PRIVKEY: string;
  readonly JWT_SIGNING_RETIRED_PUBKEY?: string | undefined;
}

export async function loadUserKeys(settings: KeySettings): Promise<UserKeys> {
  const active = await importKey('JWT_SIGNING_PRIVKEY', () =>
    jose.importPKCS8(settings.JWT_SIGNING_PRIVKEY, 'RS256', { extractable: true }),
  );

  const retiredText = settings.JWT_SIGNING_RETIRED_PUBKEY;

  const retired =
    retiredText === undefined
      ? []
      : [
          await importKey('JWT_SIGNING_RETIRED_PUBKEY', () =>
            jose.importSPKI(retiredText, 'RS256'),
          ),
        ];

  const published = await exportSigningKeySet({ active, retired });

  return { ...published, signingKey: active };
}

async function importKey(
  name: string,
  read: () => Promise<jose.CryptoKey>,
): Promise<jose.CryptoKey> {
  try {
    return await read();
  } catch {
    // the cause is left out, because it can hold part of the setting
    throw new Error(`${name} is not an RS256 key in PEM`);
  }
}
