import { startGameSession } from '../start-game-session';

// the account that the game has signed in on this device, or null when it has none
export async function readSavedAccount(): Promise<string | null> {
  const game = await startGameSession();
  const session = await game.readSession();

  return session?.accountID ?? null;
}
