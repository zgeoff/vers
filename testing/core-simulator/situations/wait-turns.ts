import { turn } from '../with-device';

// Lets work that's due go on, for a test that checks that nothing more happened.
export async function waitTurns(count = 50) {
  for (let index = 0; index < count; index++) {
    await turn();
  }
}
