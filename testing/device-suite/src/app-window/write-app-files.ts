import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeDesktopPage } from '@vers/scripts/write-desktop-page';
import { writeDesktopProgram } from '@vers/scripts/write-desktop-program';
import invariant from 'tiny-invariant';

// Builds the app's page and its program as a release does, and a second program whose enemies drop
// each item that they can. The page needs the generated styles.
export async function writeAppFiles(folder: string): Promise<void> {
  // Windows runs only a file with this ending, and Linux runs any
  const program = join(folder, 'program.exe');
  const generous = join(folder, 'generous-program.exe');

  await writeDesktopPage(join(folder, 'page'));

  await writeDesktopProgram({
    main: join(import.meta.dir, '../device-side/app.ts'),
    outfile: program,
  });

  // the copy is a program too, and keeps the right to run
  await copyFile(program, generous);

  const bytes = await readFile(program);

  await writeFile(generous, makeGenerous(bytes));
}

// The compiled program holds its scripts as plain text, and a text of the same length can take the
// place of another.
function makeGenerous(program: Buffer) {
  let changed = 0;

  // the compiler writes the key with its quotes or without them
  for (const key of ['chance', 'chance"']) {
    const seldom = `${key}: 1e5`;
    let at = program.indexOf(seldom);

    while (at !== -1) {
      program.write(`${key}: 1e6`, at);

      changed += 1;
      at = program.indexOf(seldom, at);
    }
  }

  invariant(changed > 0, 'The program holds no chance of a drop');

  return program;
}
