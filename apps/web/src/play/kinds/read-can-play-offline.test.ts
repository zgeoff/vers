import { expect, test } from 'bun:test';
import { readCanPlayOffline } from './read-can-play-offline';

test('it can where the browser gives the page a folder', async () => {
  const can = await readCanPlayOffline({ getDirectory: () => Promise.resolve({}) });

  expect(can).toBeTrue();
});

test('it can not in a private window that refuses the folder', async () => {
  const can = await readCanPlayOffline({
    getDirectory: () => Promise.reject(new DOMException('No access', 'SecurityError')),
  });

  expect(can).toBeFalse();
});

test.each([{ storage: undefined }, { storage: {} }])(
  'it can not in a browser with no folders, whose storage is $storage',
  async (row) => {
    const can = await readCanPlayOffline(row.storage);

    expect(can).toBeFalse();
  },
);
