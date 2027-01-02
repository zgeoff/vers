import { expect, test } from 'bun:test';
import { Icon } from '@vers/design-system';
import { renderWithAddress } from '../test-utils/render-with-address';
import { NavRail } from './nav-rail';

test('it links every rail destination to its route, with each feature below the stash', () => {
  const rendered = renderWithAddress(
    <NavRail
      avatarName="Karnak"
      features={[{ Glyph: Icon.Forge, label: 'Forge', to: '/explore/node/forge' }]}
      hasActivity
    />,
  );

  const links = rendered
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);

  expect(links).toStrictEqual([
    ['K', '/game/avatars'],
    ['Engage', '/game/activity'],
    ['Respite', '/game/respite'],
    ['Explore', '/game/explore'],
    ['Avatar', '/game/avatar'],
    ['Stash', '/game/stash'],
    ['Forge', '/game/explore/node/forge'],
    ['Codex', '/game/codex'],
    ['Settings', '/game/settings'],
  ]);
});

test("it draws the chosen destination's label in one colour, against its fill", () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" features={[]} hasActivity />,
    '/stash',
  );

  const classes = [...rendered.getByRole('link', { name: 'Stash' }).classList];

  expect(classes.filter((name) => /^(?:hover:)?(?:bg-c|c)_/u.test(name))).toIncludeSameMembers([
    'bg-c_text.primary',
    'c_bg.panel',
    'hover:c_bg.panel',
  ]);
});

test('it disables the Engage destination when no activity is running', () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" features={[]} hasActivity={false} />,
  );

  expect(rendered.queryByRole('link', { name: /Engage/u })).not.toBeInTheDocument();
  expect(rendered.getByText('Engage').closest('[aria-disabled="true"]')).not.toBeNull();
});

test('it marks the destination of an address below it as the current page', () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" features={[]} hasActivity />,
    '/explore/node/3_1',
  );

  const current = rendered
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent);

  expect(current).toStrictEqual(['Explore']);
});
