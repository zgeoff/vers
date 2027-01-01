import { expect, test } from 'bun:test';
import { renderWithRouter } from '../test-utils/render-with-router';
import { NotFoundScreen } from './not-found-screen';

test('it says that the page does not exist, and links home', async () => {
  const rendered = renderWithRouter(<NotFoundScreen />);

  const message = await rendered.findByText('This page does not exist.');

  expect(message).toBeVisible();
  expect(rendered.getByRole('heading', { name: 'vers' })).toBeVisible();
  expect(rendered.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
});
