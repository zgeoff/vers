import type { LiveGame } from './types';

export function readLiveGame(
  env: Readonly<Record<string, string | undefined>>,
): LiveGame | undefined {
  const url = env['WORKSHOP_GAME_URL'] ?? '';
  const operatorKey = env['WORKSHOP_OPERATOR_KEY'] ?? '';

  if (url === '' && operatorKey === '') {
    return undefined;
  }

  // with one of the two, a publish meant for the live game would go to the local one
  if (url === '' || operatorKey === '') {
    throw new Error('Set both WORKSHOP_GAME_URL and WORKSHOP_OPERATOR_KEY, or neither');
  }

  // the message never shows the value, which may be the key in the wrong setting
  if (!URL.canParse(url)) {
    throw new Error('WORKSHOP_GAME_URL is not a URL');
  }

  return { url, operatorKey };
}
