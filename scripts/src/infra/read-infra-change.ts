import { readChangedPathsSince } from '../deploy/read-changed-paths-since';
import { readCommitRelation } from '../deploy/read-commit-relation';

interface InfraChangeOptions {
  // the base the drift check reads until an apply is recorded: the commit before the push
  readonly beforeSHA: string;
  readonly cwd?: string;

  // the newest commit whose apply the infra environment records: the prod stack matches its program
  readonly appliedSHA: string | undefined;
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

// A commit that is the last applied one or older applies nothing, such as a rerun of an old run.
// Until an apply is recorded every run plans, so a change the guard held stays pending.
export async function readInfraChange(options: Readonly<InfraChangeOptions>): Promise<InfraChange> {
  if (options.appliedSHA === undefined) {
    return { base: options.beforeSHA, changed: true };
  }

  const base = options.appliedSHA;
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
