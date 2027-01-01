import { join } from 'node:path';
import { z } from 'zod';

const CODE = new Bun.Glob('{apps,modules,services,libs,adapters}/*/src/**/*.{ts,tsx,mts,cts}');

// Tests plant slots of their own, and a released migration keeps the names of its day. The shop prices
// an item by its class, and the engine's example fight names a skill, which can share a slot's name.
const LEFT_OUT =
  /\.test\.[cm]?tsx?$|\/test-utils\/|\/src\/tables\/(?:add|create|remove|wipe)-[^/]+$|^modules\/shop\/|^modules\/fight\/src\/build-example-fight\.ts$/u;

const slotSchema = z.object({ id: z.string() });
const contentSchema = z.object({ gear: z.object({ slots: slotSchema.array() }) });

// Lists each file of the game's code that names a slot of the starting content, which alone says what
// slots there are. The original game's services, in the `old` folders, have slots of their own.
export async function readSlotNames(
  root: string,
  old: ReadonlyArray<string>,
): Promise<Array<string>> {
  const file = Bun.file(join(root, 'modules/play/starting-content.json'));

  const document: unknown = await file.json();

  const ids = contentSchema.parse(document).gear.slots.map((slot) => slot.id);

  if (ids.length === 0) {
    return [];
  }

  // as a string, a field that code reads, or a key
  const forms = ids.flatMap((id) => [`['"\`]${id}['"\`]`, `\\.${id}\\b`, `\\b${id}\\??:`]);

  const names = new RegExp(forms.join('|'), 'u');

  const named: Array<string> = [];

  for (const path of CODE.scanSync({ cwd: root })) {
    if (LEFT_OUT.test(path) || old.some((folder) => path.startsWith(`${folder}/`))) {
      continue;
    }

    const text = await Bun.file(join(root, path)).text();

    if (names.test(text)) {
      named.push(path);
    }
  }

  return named.toSorted();
}
