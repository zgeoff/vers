import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { OfflinePlay } from './offline-play';

test('it says that offline play needs no account, beside each way to play it', () => {
  const rendered = render(<OfflinePlay />);

  expect(rendered.getByText(/You need no account and no connection/u)).toBeVisible();

  expect(
    rendered.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]),
  ).toStrictEqual([
    ['Play in your browser', '/play'],
    [
      'Download for Windows',
      'https://github.com/zgeoff/vers/releases/latest/download/vers-windows.zip',
    ],
    [
      'Download for Linux',
      'https://github.com/zgeoff/vers/releases/latest/download/vers-linux.tar.gz',
    ],
  ]);
});
