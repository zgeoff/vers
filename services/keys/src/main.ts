import { runService, startListener } from '@vers/link-http';
import type { Boot } from '@vers/link-http';
import { startKeys } from './start-keys';

export function main(boot: Boot) {
  const settings = boot.settings;

  return startListener(boot, (link) => startKeys({ link, root: settings.root }));
}

if (import.meta.main) {
  await runService('keys', main);
}
