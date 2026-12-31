import { expect, test } from 'bun:test';
import { fireEvent } from '@testing-library/react';
import { renderWithAddress } from '../test-utils/render-with-address';
import { GameLink } from './game-link';

test('it opens the path in the app and keeps the browser on the page', () => {
  const rendered = renderWithAddress(<GameLink to="/stash">Stash</GameLink>);
  const wentOn = fireEvent.click(rendered.getByRole('link', { name: 'Stash' }));

  expect({ opened: rendered.opened, wentOn }).toStrictEqual({ opened: ['/stash'], wentOn: false });
});

test('it carries the href that the app gives the path', () => {
  const rendered = renderWithAddress(<GameLink to="/stash">Stash</GameLink>);

  expect(rendered.getByRole('link', { name: 'Stash' })).toHaveAttribute('href', '/game/stash');
});

test.each([
  ['/avatars', 'page'],
  ['/avatars/create', 'page'],
  ['/avatar', null],
  ['/', null],
])('it says at %s whether it links to the current page', (current, expected) => {
  const rendered = renderWithAddress(<GameLink to="/avatars">Avatars</GameLink>, current);

  expect(rendered.getByRole('link', { name: 'Avatars' }).getAttribute('aria-current')).toBe(
    expected,
  );
});

test.each([
  { ctrlKey: true },
  { metaKey: true },
  { shiftKey: true },
  { altKey: true },
  { button: 1 },
])('it leaves a click with %o to the browser', (init) => {
  const rendered = renderWithAddress(<GameLink to="/stash">Stash</GameLink>);
  const wentOn = fireEvent.click(rendered.getByRole('link', { name: 'Stash' }), init);

  expect({ opened: rendered.opened, wentOn }).toStrictEqual({ opened: [], wentOn: true });
});
