import { createDemoSeed } from '@vers/mock-services';
import { buildAccountsMockHandlers } from '@vers/mock-services/accounts';
import { buildActivityMockHandlers } from '@vers/mock-services/activity';
import { buildAvatarMockHandlers } from '@vers/mock-services/avatar';
import { buildKeysMockHandlers } from '@vers/mock-services/keys';
import { buildReplayMockHandlers } from '@vers/mock-services/replay';
import { buildTinybirdMockHandlers } from '@vers/mock-services/tinybird';
import type { HttpHandler } from 'msw';
import { SERVICE_URLS } from '../lib/rpc/service-urls';

await createDemoSeed();

export const handlers: Array<HttpHandler> = [
  // the literal origin pairs with the preload's TINYBIRD_URL assignment — env isn't readable
  // here, since this module's imports evaluate before the preload's assignments run
  ...buildTinybirdMockHandlers('https://tinybird.test'),
  ...buildAccountsMockHandlers(SERVICE_URLS.accounts),
  ...buildAvatarMockHandlers(SERVICE_URLS.avatar),
  ...buildActivityMockHandlers(SERVICE_URLS.activity),
  ...buildKeysMockHandlers(SERVICE_URLS.keys),
  ...buildReplayMockHandlers(SERVICE_URLS.replay),
];
