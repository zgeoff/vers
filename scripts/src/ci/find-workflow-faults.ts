import { z } from 'zod';

interface WorkflowFaultInput {
  // the text of main.yml and infra-drift.yml
  readonly infraDriftWorkflow: string;
  readonly mainWorkflow: string;

  // the jobs of main.yml that ship to production, and the jobs that only report on a run
  readonly releaseJobs: ReadonlyArray<string>;
  readonly reportJobs: ReadonlyArray<string>;

  // the release job that boots the stored images before any job changes production: every release
  // job that it does not wait for needs it
  readonly gateJob: string;

  // the repository secrets that the tests read; a release job reads none of them, because a run on
  // a branch can read a repository secret, and a release job holds production credentials only
  readonly testOnlySecrets: ReadonlyArray<string>;
}

const environmentSchema = z.union([z.string(), z.looseObject({ name: z.string() })]);
const needsSchema = z.union([z.string(), z.array(z.string())]);

const jobSchema = z.looseObject({
  environment: environmentSchema.optional(),
  needs: needsSchema.optional(),
  secrets: z.unknown().optional(),
});

const workflowSchema = z.object({ jobs: z.record(z.string(), jobSchema) });

export function findWorkflowFaults(input: Readonly<WorkflowFaultInput>): ReadonlyArray<string> {
  const workflow = workflowSchema.parse(Bun.YAML.parse(input.mainWorkflow));
  const infraDrift = workflowSchema.parse(Bun.YAML.parse(input.infraDriftWorkflow));
  const testJobs = Object.keys(workflow.jobs).filter((name) => !isReleaseOrReport(input, name));
  const gate = workflow.jobs[input.gateJob];
  const beforeGate = gate === undefined ? [] : listNeeds(gate);

  const releaseFaults = input.releaseJobs.flatMap((name) => {
    const job = workflow.jobs[name];

    if (job === undefined) {
      return [`main.yml has no release job ${name}`];
    }

    const isGated = name !== input.gateJob && !beforeGate.includes(name);

    const gateFaults =
      isGated && !isReachable(workflow.jobs, name, input.gateJob)
        ? [
            `release job ${name} does not wait for ${input.gateJob}, so it can change production first`,
          ]
        : [];

    return [
      ...findEnvironmentFaults(name, job),
      ...findNeedsFaults(name, job, testJobs),
      ...gateFaults,
      ...findTestSecretFaults(name, job, input.testOnlySecrets),
    ];
  });

  return [
    ...releaseFaults,
    ...findEnvironmentlessSecretFaults('main.yml', workflow.jobs, input.testOnlySecrets),
    ...findEnvironmentlessSecretFaults('infra-drift.yml', infraDrift.jobs, input.testOnlySecrets),
    ...findProductionSecretFaults(infraDrift.jobs, collectProductionSecrets(workflow.jobs, input)),
  ];
}

function isReleaseOrReport(input: Readonly<WorkflowFaultInput>, name: string): boolean {
  return input.releaseJobs.includes(name) || input.reportJobs.includes(name);
}

type Job = z.infer<typeof jobSchema>;

function listNeeds(job: Job): ReadonlyArray<string> {
  return typeof job.needs === 'string' ? [job.needs] : (job.needs ?? []);
}

// whether job waits for target, directly or through the jobs it needs
function isReachable(
  jobs: Readonly<Record<string, Job>>,
  name: string,
  target: string,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  const job = jobs[name];

  if (job === undefined || seen.has(name)) {
    return false;
  }

  return listNeeds(job).some(
    (need) => need === target || isReachable(jobs, need, target, new Set([...seen, name])),
  );
}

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

// A repository secret reaches every run, including a run on a branch, so a job that reads any
// secret besides its own run's token and the tests' secrets runs in an environment, which holds
// that secret and says which refs may read it.
function findEnvironmentlessSecretFaults(
  workflowName: string,
  jobs: Readonly<Record<string, Job>>,
  testOnlySecrets: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const allowed = new Set([
    'GITHUB_TOKEN',
    ...testOnlySecrets.map((secret) => secret.toUpperCase()),
  ]);

  return Object.entries(jobs).flatMap(([name, job]) => {
    const reads = collectSecretReads(job);
    const outside = [...reads.names].filter((secret) => !allowed.has(secret));

    if ((outside.length === 0 && !reads.isDynamic) || findEnvironment(job) !== undefined) {
      return [];
    }

    return [
      `${workflowName} job ${name} reads ${[...outside, ...(reads.isDynamic ? ['secrets'] : [])].join(', ')} outside an environment`,
    ];
  });
}

// A repository secret reaches a job whose environment holds no secret of that name, so a job
// outside the release environment, such as the preview, reads no name that a release job reads.
function findProductionSecretFaults(
  jobs: Readonly<Record<string, Job>>,
  productionSecrets: ReadonlySet<string>,
): ReadonlyArray<string> {
  return Object.entries(jobs)
    .filter(([, job]) => findEnvironment(job) !== 'release')
    .flatMap(([name, job]) =>
      [...collectSecretReads(job).names]
        .filter((secret) => productionSecrets.has(secret) && secret !== 'GITHUB_TOKEN')
        .map(
          (secret) =>
            `infra-drift.yml job ${name} reads ${secret}, a production secret, outside the release environment`,
        ),
    );
}

// the secret names that the release jobs read: each holds a production credential
function collectProductionSecrets(
  jobs: Readonly<Record<string, Job>>,
  input: Readonly<WorkflowFaultInput>,
): ReadonlySet<string> {
  return new Set(
    input.releaseJobs.flatMap((name) => {
      const job = jobs[name];

      return job === undefined ? [] : [...collectSecretReads(job).names];
    }),
  );
}
