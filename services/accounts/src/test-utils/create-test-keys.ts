import { createKeys } from '@vers/test-signer/create-keys';

export async function createTestKeys() {
  const player = await createKeys();
  const yes = await createKeys();
  const game = await createKeys();
  const web = await createKeys();

  return { game, player, web, yes };
}
