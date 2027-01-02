import { expect, test } from 'bun:test';
import { within } from '@testing-library/react';
import { Icon } from '@vers/design-system';
import invariant from 'tiny-invariant';
import { renderWithAddress } from '../test-utils/render-with-address';
import { NavRail } from './nav-rail';

test('it links every rail destination to its route, with each feature below the stash', () => {
  const rendered = renderWithAddress(
    <NavRail
      avatarName="Karnak"
      features={[{ Glyph: Icon.Forge, label: 'Forge', to: '/explore/node/forge' }]}
      run="going"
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

test('it folds the last buttons that the window has no room for, and never the settings', () => {
  const rendered = renderWithAddress(
    <NavRail
      avatarName="Karnak"
      features={Array.from({ length: 6 }, (_, index) => ({
        Glyph: Icon.Forge,
        label: `Toy ${index}`,
        to: `/explore/node/${index}`,
      }))}
      run="going"
    />,
  );

  const more = rendered.getByRole('button', { name: 'More' });
  const panelID = more.getAttribute('popovertarget') ?? '';
  const panel = document.querySelector<HTMLElement>(`#${CSS.escape(panelID)}`);

  invariant(panel, 'The button opens nothing');

  const folded = within(panel)
    .getAllByRole('link')
    .map((link) => link.textContent);

  // the window of the test DOM is 768 high, which has room for 11
  expect(folded).toStrictEqual(['Toy 3', 'Toy 4', 'Toy 5', 'Codex']);
  expect(more.parentElement?.lastElementChild).toHaveTextContent('Settings');
});

test("it draws the chosen destination's label in one colour, against its fill", () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" features={[]} run="going" />,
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
  const rendered = renderWithAddress(<NavRail avatarName="Karnak" features={[]} run="none" />);

  expect(rendered.queryByRole('link', { name: /Engage/u })).not.toBeInTheDocument();
  expect(rendered.getByText('Engage').closest('[aria-disabled="true"]')).not.toBeNull();
});

test.each([
  {
    title: 'marks the Engage destination while a run waits',
    run: 'waiting',
    path: '/explore',
    label: 'Engage, the run waits for you',
  },
  {
    title: 'leaves Engage plain while a run goes on',
    run: 'going',
    path: '/explore',
    label: 'Engage',
  },
  {
    title: 'leaves Engage plain on the page of the waiting run',
    run: 'waiting',
    path: '/activity',
    label: 'Engage',
  },
] as const)('it $title', (row) => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" features={[]} run={row.run} />,
    row.path,
  );

  expect(rendered.getByRole('link', { name: /^Engage/u }).textContent).toBe(row.label);
});

test('it marks the destination of an address below it as the current page', () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" features={[]} run="going" />,
    '/explore/node/3_1',
  );

  const current = rendered
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent);

  expect(current).toStrictEqual(['Explore']);
});
