import { expect, test } from 'bun:test';
import { buildReturnRedirect } from './build-return-redirect';

test.each(['/play', '/play/explore', '/play?from=mail'])(
  'it loads the whole page for the game at %s',
  (path) => {
    expect(buildReturnRedirect(path, '/respite').options).toMatchObject({
      href: path,
      reloadDocument: true,
    });
  },
);

test.each(['/account', '/playground'])('it leaves the site’s own page %s to the router', (path) => {
  expect(buildReturnRedirect(path, '/respite').options).toMatchObject({
    href: path,
    reloadDocument: false,
  });
});

test('it falls back for a target on another site', () => {
  expect(buildReturnRedirect('//evil.example', '/respite').options).toMatchObject({
    href: '/respite',
    reloadDocument: false,
  });
});
