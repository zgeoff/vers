import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import { submitWithYes } from './submit-with-yes';

test.each([null, { by: 'a', signature: 'test', untilMs: 1 }])(
  'it requests consent when missing or refused %o',
  async (yes) => {
    const ask = { key: 'one', moves: [] };

    const answer = await submitWithYes(
      {
        submit: () => Promise.resolve({ kind: 'refused', why: 'no-consent' }),
        readItems: unbuilt,
        readPurse: unbuilt,
        listHolds: unbuilt,
        readHold: unbuilt,
      },
      ask,
      yes,
    );

    expect(answer).toStrictEqual({ kind: 'needs-yes', ask });
  },
);
