import { expect, test } from 'bun:test';
import { chainsSchema } from './chains-schema';

test('it keeps a chain that records how the rules refuse a draft of no kind', () => {
  const chains = [
    {
      input: {
        name: 'refused',
        version: 1,
        content: { contentVersion: 'one' },
        facts: [],
        mapSeed: 1,
        avatarID: 'ada',
        from: { core: null, pay: null, puts: [] },
        drafts: [{ kind: '', body: null }],
      },
      result: [{ refused: 'malformed' }],
    },
  ];

  const parsed: unknown = chainsSchema.parse(chains);

  expect(parsed).toStrictEqual(chains);
});
