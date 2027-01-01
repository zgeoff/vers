import { buildLists, readFormattedList } from './build-lists';
import { buildManifest } from './build-manifest';
import { listRegistrations } from './list-registrations';
import type { Fault } from './types';

type Lists = Parameters<typeof buildLists>[0];

interface Registration {
  readonly files: Record<string, string>;
  readonly faults: Array<Fault>;
}

// Everything outside a feature or an effect that names it: the generated lists and the manifests.
export async function readRegistration(
  data: Lists,
  packages: ReadonlySet<string>,
  read: (path: string) => string | undefined,
): Promise<Registration> {
  const files: Record<string, string> = {};
  const faults: Array<Fault> = [];

  for (const [path, source] of Object.entries(buildLists(data))) {
    files[path] = await readFormattedList(path, source);
  }

  for (const [path, wanted] of Object.entries(listRegistrations({ ...data, packages }))) {
    const source = read(path);

    if (source === undefined && wanted.length === 0) {
      continue;
    }

    const manifest = source === undefined ? null : buildManifest(source, wanted, packages);

    if (manifest === null) {
      faults.push({
        check: 1,
        message: `Sort the dependencies of ${path}, and give each feature and effect workspace:*.`,
      });

      continue;
    }

    files[path] = manifest;
  }

  return { files, faults };
}
