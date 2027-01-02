import { expect, test } from 'bun:test';
import { buildFileCommand } from './build-file-command';

test('it selects the file in the file manager of Windows', () => {
  expect(buildFileCommand('windows', String.raw`C:\Users\Ada\a.save`)).toStrictEqual([
    'explorer.exe',
    String.raw`/select,C:\Users\Ada\a.save`,
  ]);
});

test('it opens the folder of the file on Linux', () => {
  expect(buildFileCommand('linux', '/home/ada/Downloads/a.save')).toStrictEqual([
    'xdg-open',
    '/home/ada/Downloads',
  ]);
});
