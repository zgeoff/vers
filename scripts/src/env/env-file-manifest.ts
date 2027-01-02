import type { EnvFileManifestEntry } from './types';

export const ENV_FILE_MANIFEST: ReadonlyArray<EnvFileManifestEntry> = [
  {
    itemTitle: 'DOTENV_APP_WEB_E2E',
    targetPath: 'apps/web/.env.e2e',
    vault: 'vers-ci',
  },
  {
    itemTitle: 'DOTENV_APP_WEB_DEV',
    targetPath: 'apps/web/.env.development.local',
    vault: 'vers-ci',
  },
];
