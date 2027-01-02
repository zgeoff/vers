import { expect, test } from 'bun:test';
import { buildPageCommand } from './build-page-command';

test.each([
  ['windows', ['rundll32.exe', 'url.dll,FileProtocolHandler']],
  ['linux', ['xdg-open']],
] as const)('it passes the whole address as one argument on %s', (system, command) => {
  const address = 'https://vers.test/app-sign-in?challenge=a&state=b%20c';

  expect(buildPageCommand(system, address)).toStrictEqual([...command, address]);
});
