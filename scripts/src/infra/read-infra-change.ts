import { readChangedPathsSince } from '../deploy/read-changed-paths-since';
import { readCommitRelation } from '../deploy/read-commit-relation';

interface InfraChangeOptions {
  // a stand-in for a run with no passed push run before it: the commit before the push
  readonly beforeSHA: string;
  readonly cwd?: string;

  // the commit the last passed push run on main tested: infra was reconciled up to it
  readonly passedSHA: string | undefined;
}

interface InfraChange {
  readonly base: string;
  readonly changed: boolean;
}

// the root manifest's catalog and the lockfile pin the program's Pulumi packages
const INFRA_PATHS = [
  'infra/**',
  'package.json',
  'bun.lock',
  'scripts/src/infra/**',
  'scripts/src/bin/infra-plan-check.ts',
  'scripts/src/bin/infra-step.ts',
  'scripts/src/bin/pulumi-stack.ts',
];

export function hasInfraChange(changedPaths: ReadonlyArray<string>): boolean {
  const globs = INFRA_PATHS.map((path) => new Bun.Glob(path));

  return changedPaths.some((changed) => globs.some((glob) => glob.match(changed)));
}

// A commit that is the last passed one or older applies nothing, such as a rerun of an old run,
// because its program would revert what a newer run applied.
export async function readInfraChange(options: Readonly<InfraChangeOptions>): Promise<InfraChange> {
  const base = options.passedSHA ?? options.beforeSHA;
  const gitOptions = options.cwd === undefined ? {} : { cwd: options.cwd };

  const relation = await readCommitRelation(base, gitOptions);

  if (relation === 'same' || relation === 'descendant') {
    return { base, changed: false };
  }

  if (relation === 'ancestor') {
    const paths = await readChangedPathsSince(base, gitOptions);

    return { base, changed: hasInfraChange(paths) };
  }

  return { base: options.beforeSHA, changed: true };
}
