import * as jose from 'jose';
import type { PlayerKeys } from './types';

interface KeySettings {
  readonly PLAYER_TOKEN_SIGNING_KEY: string;
  readonly YES_SIGNING_KEY: string;
}

export async function loadPlayerKeys(settings: KeySettings): Promise<PlayerKeys> {
  const token = await importKey('PLAYER_TOKEN_SIGNING_KEY', settings.PLAYER_TOKEN_SIGNING_KEY);
  const yes = await importKey('YES_SIGNING_KEY', settings.YES_SIGNING_KEY);

  if (token.id === yes.id) {
    throw new Error('YES_SIGNING_KEY signs nothing but a yes, so it needs a key of its own');
  }

  return { token, yes: yes.privateKey };
}

async function importKey(name: string, text: string): Promise<PlayerKeys['token']> {
  try {
    const privateKey = await jose.importPKCS8(text, 'Ed25519', { extractable: true });
    const exported = await jose.exportJWK(privateKey);

    // the thumbprint covers the public half alone
    const id = await jose.calculateJwkThumbprint(exported);

    return { id, privateKey };
  } catch {
    // the cause is left out, because it can hold part of the setting
    throw new Error(`${name} is not an Ed25519 private key in PKCS8 PEM`);
  }
}
