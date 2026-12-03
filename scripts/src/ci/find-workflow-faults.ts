import { z } from 'zod';

interface WorkflowFaultInput {
  // the text of .github/ci.yml, main.yml and pr.yml
  readonly ciSettings: string;
  readonly mainWorkflow: string;
  readonly prWorkflow: string;

  // the script names that the root package.json defines
  readonly packageScripts: ReadonlyArray<string>;

  // the jobs of main.yml that ship to production, and the jobs that only report on a run
  readonly releaseJobs: ReadonlyArray<string>;
  readonly reportJobs: ReadonlyArray<string>;

  // the repository secrets that the tests read; a release job reads none of them, because a run on
  // a branch can read a repository secret, and a release job holds production credentials only
  readonly testOnlySecrets: ReadonlyArray<string>;
}

const environmentSchema = z.union([z.string(), z.looseObject({ name: z.string() })]);
const needsSchema = z.union([z.string(), z.array(z.string())]);

const jobSchema = z.looseObject({
  environment: environmentSchema.optional(),
  if: z.union([z.string(), z.boolean()]).optional(),
  needs: needsSchema.optional(),
});

const workflowSchema = z.object({ jobs: z.record(z.string(), jobSchema) });
const ciSettingsSchema = z.object({ scripts: z.array(z.string()).default([]) });

export function findWorkflowFaults(input: Readonly<WorkflowFaultInput>): ReadonlyArray<string> {
  const settings = ciSettingsSchema.parse(Bun.YAML.parse(input.ciSettings));
  const workflow = workflowSchema.parse(Bun.YAML.parse(input.mainWorkflow));
  const testJobs = Object.keys(workflow.jobs).filter((name) => !isReleaseOrReport(input, name));

  const scriptFaults = settings.scripts
    .filter((script) => !input.packageScripts.includes(script))
    .map((script) => `ci.yml lists the script ${script}, which package.json lacks`);

  const releaseFaults = input.releaseJobs.flatMap((name) => {
    const job = workflow.jobs[name];

    if (job === undefined) {
      return [`main.yml has no release job ${name}`];
    }

    return [
      ...findEnvironmentFaults(name, job),
      ...findConditionFaults(name, job),
      ...findNeedsFaults(name, job, testJobs),
      ...findSecretFaults(name, job, input.testOnlySecrets),
    ];
  });

  return [...scriptFaults, ...findGateFaults(input.prWorkflow), ...releaseFaults];
}

function isReleaseOrReport(input: Readonly<WorkflowFaultInput>, name: string): boolean {
  return input.releaseJobs.includes(name) || input.reportJobs.includes(name);
}

type Job = z.infer<typeof jobSchema>;

function findEnvironmentFaults(name: string, job: Job): ReadonlyArray<string> {
  const environment = typeof job.environment === 'object' ? job.environment.name : job.environment;

  return environment === 'release'
    ? []
    : [`release job ${name} does not run in the release environment`];
}

const PUSH_ONLY = "github.event_name == 'push'";

function findConditionFaults(name: string, job: Job): ReadonlyArray<string> {
  const condition = typeof job.if === 'string' ? job.if : '';

  return condition.includes(PUSH_ONLY)
    ? []
    : [`release job ${name} does not run only on a push: its if lacks ${PUSH_ONLY}`];
}

function findNeedsFaults(
  name: string,
  job: Job,
  testJobs: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const needs = listNeeds(job);

  return testJobs
    .filter((testJob) => !needs.includes(testJob))
    .map((testJob) => `release job ${name} does not need the test job ${testJob}`);
}

function listNeeds(job: Job): ReadonlyArray<string> {
  return typeof job.needs === 'string' ? [job.needs] : (job.needs ?? []);
}

const SECRET_REFERENCE = /secrets\.(?<name>[A-Za-z0-9_]+)/gu;

function findSecretFaults(
  name: string,
  job: Job,
  testOnlySecrets: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const matches = JSON.stringify(job).matchAll(SECRET_REFERENCE);

  const read = new Set([...matches].map((match) => match.groups?.['name']));

  return testOnlySecrets
    .filter((secret) => read.has(secret))
    .map(
      (secret) => `release job ${name} reads ${secret}, a repository secret that only tests read`,
    );
}

// pr-gate judges only the jobs it gets, so the pr job lists every other job of pr.yml
function findGateFaults(prWorkflowText: string): ReadonlyArray<string> {
  const workflow = workflowSchema.parse(Bun.YAML.parse(prWorkflowText));
  const gate = workflow.jobs['pr'];

  if (gate === undefined) {
    return ['pr.yml has no pr job'];
  }

  const needs = listNeeds(gate);

  return Object.keys(workflow.jobs)
    .filter((name) => name !== 'pr' && !needs.includes(name))
    .map((name) => `the pr job of pr.yml does not need ${name}`);
}
