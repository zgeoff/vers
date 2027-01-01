import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';

export async function createKeys() {
  const pair = await generateKeyPair('Ed25519', { extractable: true });

  return {
    privateKey: await exportPKCS8(pair.privateKey),
    publicKey: await exportSPKI(pair.publicKey),
  };
}
