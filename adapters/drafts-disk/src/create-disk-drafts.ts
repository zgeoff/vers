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

  // null for a draft that the page or another command removed since the folder was read
  const probeSaved = async (name: string) => {
    const [info] = await Promise.allSettled([readSaved(name)]);

    if (info.status === 'fulfilled') {
      return info.value;
    }

    if (isRecord(info.reason) && info.reason['code'] === 'ENOENT') {
      return null;
    }

    throw info.reason;
  };

  return {
    async list() {
      await mkdir(folder, { recursive: true });

      const files = await readdir(folder);

      const names = files
        .filter((file) => /^[a-z0-9-]+\.json$/u.test(file))
        .map((file) => file.slice(0, -EXTENSION.length));

      const drafts = await Promise.all(names.map((name) => probeSaved(name)));

      return drafts.filter((draft) => draft !== null);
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
