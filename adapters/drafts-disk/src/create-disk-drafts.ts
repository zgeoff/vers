import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Drafts } from '@vers/workshop';
import { isRecord, readOptionalText } from '@zgeoff/std';
import invariant from 'tiny-invariant';

const EXTENSION = '.json';

export function createDiskDrafts(folder: string): Drafts {
  const buildPath = (name: string) => {
    // the contract refuses other names, and one with a slash would leave the folder
    invariant(/^[a-z0-9-]+$/u.test(name), 'Expected a draft name');

    return join(folder, `${name}${EXTENSION}`);
  };

  const readSaved = async (name: string) => {
    const info = await stat(buildPath(name));

    return { name, savedAtMs: Math.floor(info.mtimeMs) };
  };

  return {
    async list() {
      await mkdir(folder, { recursive: true });

      const files = await readdir(folder);

      const names = files
        .filter((file) => /^[a-z0-9-]+\.json$/u.test(file))
        .map((file) => file.slice(0, -EXTENSION.length));

      return Promise.all(names.map((name) => readSaved(name)));
    },
    async read(name) {
      const path = buildPath(name);

      const text = await readOptionalText(path);

      if (text === undefined) {
        return null;
      }

      const content: unknown = JSON.parse(text);

      invariant(isRecord(content), `Expected a content file in ${path}`);

      return content;
    },
    async write(name, content) {
      const path = buildPath(name);
      const draftPath = `${path}.${crypto.randomUUID()}.tmp`;

      await mkdir(folder, { recursive: true });

      // a rename replaces the draft whole, so a crash or a reader never meets half a file
      await writeFile(draftPath, `${JSON.stringify(content, null, 2)}\n`);
      await rename(draftPath, path);

      return readSaved(name);
    },
    async remove(name) {
      await rm(buildPath(name), { force: true });
    },
  };
}
