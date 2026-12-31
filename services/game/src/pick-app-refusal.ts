import { APP_NUMBER, LOWEST_SENDING_APP } from '@vers/game-contract/constants';

// An app that is newer than this server came out in the middle of a release, so it tries again.
export function pickAppRefusal(app: string | null) {
  const number = app !== null && /^[1-9]\d{0,8}$/u.test(app) ? Number(app) : 0;

  if (number < LOWEST_SENDING_APP) {
    return 'APP_OUTDATED';
  }

  return number > APP_NUMBER ? 'SERVICE_UNAVAILABLE' : null;
}
