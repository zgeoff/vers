import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { getLogger, resetSync } from '@logtape/logtape';
import { startConsoleLog } from './start-console-log';

test('it writes a failure and its error to the console', () => {
  const written = spyOn(console, 'error').mockImplementation(() => {});

  onTestFinished(() => {
    resetSync();

    written.mockRestore();
  });

  const error = new Error('disk failed');

  startConsoleLog();
  getLogger(['vers', 'features']).error('Feature call failed', { error });

  expect(written.mock.calls).toStrictEqual([['Feature call failed', { error }]]);
});
