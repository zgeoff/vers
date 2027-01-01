import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import type { StackKeyPair, StackKeys } from './types';

// each run makes its own keys, so a token or a yes from one run is worth nothing in the next
export async function createStackKeys(): Promise<StackKeys> {
  const [features, game, player, web, yes] = await Promise.all([
    createKeyPair(),
    createKeyPair(),
    createKeyPair(),
    createKeyPair(),
    createKeyPair(),
  ]);

  const lootRoot = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');

  return { features, game, player, web, yes, lootRoot };
}

async function createKeyPair(): Promise<StackKeyPair> {
  const pair = await generateKeyPair('Ed25519', { extractable: true });

  return {
    privateKey: await exportPKCS8(pair.privateKey),
    publicKey: await exportSPKI(pair.publicKey),
  };
}
