import { expect, test } from 'bun:test';
import { readCopyQuestion } from './read-copy-question';

test.each([{ kind: 'take-over' }, { kind: 'has-file', path: '/play/assets/a.js' }])(
  'it reads the question %j',
  (question) => {
    expect(readCopyQuestion(question)).toStrictEqual(question);
  },
);

test.each([[{ kind: 'has-file' }], [{ kind: 'later' }], ['text'], [null]])(
  'it knows no question in %j',
  (data) => {
    expect(readCopyQuestion(data)).toBeNull();
  },
);
