import { expect, test } from 'bun:test';
import { renderWithAddress } from '../test-utils/render-with-address';
import { NavRail } from './nav-rail';

test('it links every rail destination to its route', () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" hasActivity hasMarket pathname="/" />,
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
    ['Market', '/game/market'],
    ['Codex', '/game/codex'],
    ['Settings', '/game/settings'],
  ]);
});

test('it disables the Engage destination when no activity is running', () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" hasActivity={false} hasMarket pathname="/" />,
  );

  expect(rendered.queryByRole('link', { name: /Engage/u })).not.toBeInTheDocument();
  expect(rendered.getByText('Engage').closest('[aria-disabled="true"]')).not.toBeNull();
});

test('it hides the Market destination when there is no market', () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" hasActivity hasMarket={false} pathname="/" />,
  );

  expect(rendered.queryByRole('link', { name: /Market/u })).not.toBeInTheDocument();
});

test('it marks the destination of an address below it as the current page', () => {
  const rendered = renderWithAddress(
    <NavRail avatarName="Karnak" hasActivity hasMarket pathname="/market/listing/listing-1" />,
  );

  const current = rendered
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent);

  expect(current).toStrictEqual(['Market']);
});
