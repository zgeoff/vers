import { expect, test } from 'bun:test';
import { AppSignInSearchSchema } from './app-sign-in-search-schema';

test.each([{}, { challenge: 'x' }, { redirectAddress: 12, state: null }])(
  'it takes a broken link: %j',
  (search) => {
    expect(AppSignInSearchSchema.parse(search)).toStrictEqual(search);
  },
);
