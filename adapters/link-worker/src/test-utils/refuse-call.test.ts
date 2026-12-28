import { expect, test } from 'bun:test';
import { refuseCall } from './refuse-call';

test('it rejects every call', async () => {
  await expect(refuseCall()).rejects.toThrow('Unexpected call');
});
