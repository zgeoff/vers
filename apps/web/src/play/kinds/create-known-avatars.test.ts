import { expect, test } from 'bun:test';
import { createStubStorage } from '../../test-utils/create-stub-storage';
import { createKnownAvatars } from './create-known-avatars';

test('it knows no avatar before a page listed any', () => {
  const known = createKnownAvatars(createStubStorage());

  expect(known.read('offline')).toStrictEqual([]);
});

test('it keeps the avatars of each kind of play apart', () => {
  const known = createKnownAvatars(createStubStorage());

  known.write('account', [{ avatarID: 'a', name: 'Heron', way: 'trade', level: 4 }]);
  known.write('offline', [{ avatarID: 'b', name: 'Egret', way: 'self-found', level: null }]);

  expect({ account: known.read('account'), offline: known.read('offline') }).toStrictEqual({
    account: [{ avatarID: 'a', name: 'Heron', way: 'trade', level: 4 }],
    offline: [{ avatarID: 'b', name: 'Egret', way: 'self-found', level: null }],
  });
});
