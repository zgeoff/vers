import type { PublicKeys } from '@vers/caller';
import * as jose from 'jose';
import type { PlayerKeys, ServiceCallSettings } from './types';

interface KeySettings {
  readonly PLAYER_TOKEN_SIGNING_KEY?: string | undefined;
  readonly PUBLIC_KEYS?: PublicKeys | undefined;
  readonly YES_SIGNING_KEY?: string | undefined;
}

// the settings are optional until the apps of the new game have their keys, and come all together
export async function loadPlayerKeys(settings: KeySettings): Promise<ServiceCallSettings | null> {
  const tokenKey = settings.PLAYER_TOKEN_SIGNING_KEY;
  const yesKey = settings.YES_SIGNING_KEY;
  const publicKeys = settings.PUBLIC_KEYS;

  if (tokenKey === undefined && yesKey === undefined && publicKeys === undefined) {
    return null;
  }

  if (tokenKey === undefined || yesKey === undefined || publicKeys === undefined) {
    throw new Error('set PLAYER_TOKEN_SIGNING_KEY, PUBLIC_KEYS and YES_SIGNING_KEY together');
  }

  const token = await importKey('PLAYER_TOKEN_SIGNING_KEY', tokenKey);
  const yes = await importKey('YES_SIGNING_KEY', yesKey);

  if (token.id === yes.id) {
    throw new Error('YES_SIGNING_KEY signs nothing but a yes, so it needs a key of its own');
  }

  return { keys: { token, yes: yes.privateKey }, publicKeys };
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
