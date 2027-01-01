import { createTestAccountsClient } from '@vers/game-http';
import { buildServiceCallOptions } from './build-service-call-options';
import type { TestAccountsPort } from './lib/qa-seed/types';

interface TestAccountsSettings {
  readonly GAME_URL?: string | undefined;
  readonly SIGNING_KEY?: string | undefined;
}

export function startTestAccounts(settings: TestAccountsSettings): TestAccountsPort | null {
  return settings.SIGNING_KEY === undefined || settings.GAME_URL === undefined
    ? null
    : createTestAccountsClient(
        buildServiceCallOptions(settings.GAME_URL, settings.SIGNING_KEY, (request, init) =>
          fetch(request, init),
        ),
      );
}
