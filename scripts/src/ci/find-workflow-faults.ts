import { z } from 'zod';

interface WorkflowFaultInput {
  // the text of main.yml
  readonly mainWorkflow: string;

  // the jobs of main.yml that ship to production, and the jobs that only report on a run
  readonly releaseJobs: ReadonlyArray<string>;
  readonly reportJobs: ReadonlyArray<string>;

  // the repository secrets that the tests read; a release job reads none of them, because a run on
  // a branch can read a repository secret, and a release job holds production credentials only
  readonly testOnlySecrets: ReadonlyArray<string>;

  // the release jobs of the original game, the only ones that read its database
  readonly databaseJobs: ReadonlyArray<string>;
}

const environmentSchema = z.union([z.string(), z.looseObject({ name: z.string() })]);
const needsSchema = z.union([z.string(), z.array(z.string())]);

const jobSchema = z.looseObject({
  environment: environmentSchema.optional(),
  needs: needsSchema.optional(),
  secrets: z.unknown().optional(),
});

const workflowSchema = z.object({
  env: z.unknown().optional(),
  jobs: z.record(z.string(), jobSchema),
});

export function findWorkflowFaults(input: Readonly<WorkflowFaultInput>): ReadonlyArray<string> {
  const workflow = workflowSchema.parse(Bun.YAML.parse(input.mainWorkflow));
  const testJobs = Object.keys(workflow.jobs).filter((name) => !isReleaseOrReport(input, name));

  return input.releaseJobs.flatMap((name) => {
    const job = workflow.jobs[name];

    if (job === undefined) {
      return [`main.yml has no release job ${name}`];
    }

    // every job also gets the variables that the whole workflow sets
    const jobWithEnv = { ...job, workflowEnv: workflow.env };

    return [
      ...findEnvironmentFaults(name, job),
      ...findNeedsFaults(name, job, [
        ...testJobs,
        ...collectEarlierReleaseJobs(input, workflow.jobs, job),
      ]),
      ...findTestSecretFaults(name, jobWithEnv, input.testOnlySecrets),
      ...findDatabaseFaults(name, jobWithEnv, input.databaseJobs),
    ];
  });
}

function isReleaseOrReport(input: Readonly<WorkflowFaultInput>, name: string): boolean {
  return input.releaseJobs.includes(name) || input.reportJobs.includes(name);
}

type Job = z.infer<typeof jobSchema>;

function findEnvironmentFaults(name: string, job: Job): ReadonlyArray<string> {
  return findEnvironment(job) === 'release'
    ? []
    : [`release job ${name} does not run in the release environment`];
}

function findEnvironment(job: Job): string | undefined {
  return typeof job.environment === 'object' ? job.environment.name : job.environment;
}

function findNeedsFaults(
  name: string,
  job: Job,
  requiredJobs: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const needs = listNeeds(job);

  return requiredJobs
    .filter((required) => !needs.includes(required))
    .map((required) => `release job ${name} does not need ${required}`);
}

function listNeeds(job: Job): ReadonlyArray<string> {
  return typeof job.needs === 'string' ? [job.needs] : (job.needs ?? []);
}

// GitHub skips a job behind a failed one, and a condition on `needs` sees that skip as a pass
function collectEarlierReleaseJobs(
  input: Readonly<WorkflowFaultInput>,
  jobs: Readonly<Record<string, Job>>,
  job: Job,
): ReadonlyArray<string> {
  const earlier = listNeeds(job).flatMap((name) => {
    const needed = jobs[name];

    return needed === undefined ? [] : listNeeds(needed);
  });

  return [...new Set(earlier)].filter((name) => input.releaseJobs.includes(name));
}

function findTestSecretFaults(
  name: string,
  job: Job,
  testOnlySecrets: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const reads = collectSecretReads(job);

  const named = testOnlySecrets
    .filter((secret) => reads.names.has(secret.toUpperCase()))
    .map(
      (secret) => `release job ${name} reads ${secret}, a repository secret that only tests read`,
    );

  const dynamic = reads.isDynamic
    ? [`release job ${name} reads secrets by a computed name or passes them all on`]
    : [];

  return [...named, ...dynamic];
}

// a name after a dot, or a quoted name in brackets; GitHub reads a secret's name in any case
const NAMED_SECRET =
  /\bsecrets(?:\.(?<dot>[\w-]+)|\[\s*(?<quote>['"])(?<bracket>[^'"]+)\k<quote>\s*\])/giu;

const DYNAMIC_SECRETS = /\bsecrets\b(?!\.[\w-]|\s*\[\s*['"][^'"]+['"]\s*\])/iu;

interface SecretReads {
  readonly isDynamic: boolean;
  readonly names: ReadonlySet<string>;
}

function collectSecretReads(job: Job): SecretReads {
  const expressions = collectExpressions(job);

  const names = expressions.flatMap((expression) =>
    [...expression.matchAll(NAMED_SECRET)].map((match) =>
      (match.groups?.['dot'] ?? match.groups?.['bracket'] ?? '').toUpperCase(),
    ),
  );

  return {
    isDynamic: job.secrets === 'inherit' || expressions.some((text) => DYNAMIC_SECRETS.test(text)),
    names: new Set(names),
  };
}

const EXPRESSION_BODY = /\$\{\{(?<body>[\s\S]*?)\}\}/gu;

// the text of each expression that a job holds: the bodies of its `${{ }}` and its bare `if`
function collectExpressions(value: unknown, key?: string): ReadonlyArray<string> {
  if (typeof value === 'string') {
    return key === 'if'
      ? [value]
      : [...value.matchAll(EXPRESSION_BODY)].map((match) => match.groups?.['body'] ?? '');
  }

  if (Array.isArray(value)) {
    return value.flatMap((item: unknown) => collectExpressions(item, key));
  }

  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([entryKey, entry]) =>
      collectExpressions(entry, entryKey),
    );
  }

  return [];
}

function findDatabaseFaults(
  name: string,
  job: Job,
  databaseJobs: ReadonlyArray<string>,
): ReadonlyArray<string> {
  return !databaseJobs.includes(name) && collectSecretReads(job).names.has('DATABASE_URL')
    ? [`release job ${name} reads DATABASE_URL, which only the original game's jobs read`]
    : [];
}
