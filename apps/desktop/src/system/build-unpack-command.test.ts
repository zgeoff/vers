import { expect, test } from 'bun:test';
import { buildUnpackCommand } from './build-unpack-command';

test('it names the system’s own tar on Windows, which reads a zip', () => {
  expect(
    buildUnpackCommand(
      'windows',
      String.raw`C:\vers\6.part\vers-windows.zip`,
      String.raw`C:\vers\6.part`,
    ),
  ).toStrictEqual([
    String.raw`C:\Windows\System32\tar.exe`,
    '-xf',
    String.raw`C:\vers\6.part\vers-windows.zip`,
    '-C',
    String.raw`C:\vers\6.part`,
  ]);
});

test('it runs tar on Linux', () => {
  expect(buildUnpackCommand('linux', '/vers/6.part/a.tar.gz', '/vers/6.part')).toStrictEqual([
    'tar',
    '-xf',
    '/vers/6.part/a.tar.gz',
    '-C',
    '/vers/6.part',
  ]);
});
