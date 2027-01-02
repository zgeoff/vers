import { join } from 'node:path';
import { z } from 'zod';

const CODE = new Bun.Glob('{apps,modules,services,libs,adapters}/*/src/**/*.{ts,tsx,mts,cts}');

// Tests plant slots of their own, and a released migration keeps the names of its day. The engine's
// example fight names a skill, which can share a slot's name.
const LEFT_OUT =
  /\.test\.[cm]?tsx?$|\/test-utils\/|\/src\/tables\/(?:add|create|remove|wipe)-[^/]+$|^modules\/fight\/src\/build-example-fight\.ts$/u;

const slotSchema = z.object({ id: z.string(), takes: z.array(z.string()).default([]) });
const contentSchema = z.object({ gear: z.object({ slots: slotSchema.array() }) });

// Lists each file of the game's code that names a slot of the starting content, which alone says what
// slots there are. A feature may write the class of an item, such as to price it, and a class can
// share a slot's name.
export async function readSlotNames(
  root: string,
  features: ReadonlyArray<string>,
): Promise<Array<string>> {
  const file = Bun.file(join(root, 'modules/play/starting-content.json'));

  const document: unknown = await file.json();

  const slots = contentSchema.parse(document).gear.slots;
  const ids = slots.map((slot) => slot.id);

  const classes = new Set(slots.flatMap((slot) => slot.takes));

  // as a string, a field that code reads, or a key
  const quoted = ids.map((id) => ({ id, form: `['"\`]${id}['"\`]` }));
  const bare = ids.flatMap((id) => [`\\.${id}\\b`, `\\b${id}\\??:`]);
  const names = buildPattern([...quoted.map((name) => name.form), ...bare]);

  const ownNames = buildPattern([
    ...quoted.filter((name) => !classes.has(name.id)).map((name) => name.form),
    ...bare,
  ]);

  const named: Array<string> = [];

  for (const path of CODE.scanSync({ cwd: root })) {
    if (LEFT_OUT.test(path)) {
      continue;
    }

    const text = await Bun.file(join(root, path)).text();

    const isFeature = features.some((feature) => path.startsWith(`modules/${feature}/`));

    if ((isFeature ? ownNames : names)?.test(text) === true) {
      named.push(path);
    }
  }

  return named.toSorted();
}

function buildPattern(forms: ReadonlyArray<string>) {
  return forms.length === 0 ? null : new RegExp(forms.join('|'), 'u');
}
