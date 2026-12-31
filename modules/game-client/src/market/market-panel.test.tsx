import { expect, test } from 'bun:test';
import userEvent from '@testing-library/user-event';
import { renderWithAddress } from '../test-utils/render-with-address';
import { MarketPanel } from './market-panel';

test('it links each listing to its detail route from the listings tab', async () => {
  const user = userEvent.setup();
  const rendered = renderWithAddress(<MarketPanel />);

  await user.click(rendered.getByRole('tab', { name: 'Listings' }));

  expect(rendered.getByRole('link', { name: 'Sunforged Blade' })).toHaveAttribute(
    'href',
    '/game/market/listing/listing-1',
  );
});
