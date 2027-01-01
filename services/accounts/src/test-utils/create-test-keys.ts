import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';

export async function createTestKeys() {
  const player = await createKeyPair();
  const yes = await createKeyPair();
  const game = await createKeyPair();
  const web = await createKeyPair();

  return { game, player, web, yes };
}

async function createKeyPair() {
  const pair = await generateKeyPair('Ed25519', { extractable: true });

  return {
    privateKey: await exportPKCS8(pair.privateKey),
    publicKey: await exportSPKI(pair.publicKey),
  };
}
