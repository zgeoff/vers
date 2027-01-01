import { ORPCError } from '@orpc/server';

export function readGame(env: Readonly<Record<string, string | undefined>>) {
  const url = env['WORKSHOP_GAME_URL'] ?? '';
  const privateKey = env['WORKSHOP_OPERATOR_KEY'] ?? '';

  // the message never shows a value, which may be the key in the wrong setting
  if (!URL.canParse(url) || privateKey === '') {
    throw new ORPCError('BAD_REQUEST', {
      message:
        'Set WORKSHOP_GAME_URL to the URL of the game, and WORKSHOP_OPERATOR_KEY to its operator key. docs/runbooks/game-services.md says how to get both.',
    });
  }

  return { origin: new URL(url).origin, privateKey };
}
