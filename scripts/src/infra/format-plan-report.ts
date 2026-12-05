import { match } from 'ts-pattern';
import type { InfraOutcome, PulumiPlanStep } from './types';

interface PlanReport {
  readonly holds: ReadonlyArray<string>;
  readonly outcome: InfraOutcome;
  readonly steps: ReadonlyArray<PulumiPlanStep>;
}

// the job's log and summary are public, so the report names each step's op and URN, never a
// resource's state
export function formatPlanReport(report: Readonly<PlanReport>): string {
  return [
    '## Apply plan (prod)',
    '',
    formatVerdict(report),
    '',
    formatSteps(report.steps),
    '',
  ].join('\n');
}

const runbookStep = 'To apply it, follow "Answer a held apply" in docs/runbooks/infra.md.';

function formatVerdict(report: Readonly<PlanReport>): string {
  const holdList = report.holds.map((hold) => `- ${hold}`).join('\n');

  return match(report)
    .with({ outcome: 'apply' }, () => 'The guard passed the plan, so the job applies it.')
    .with(
      { outcome: 'held' },
      () =>
        `The guard held the plan for a person, for these reasons:\n\n${holdList}\n\n${runbookStep}`,
    )
    .exhaustive();
}

function formatSteps(steps: ReadonlyArray<PulumiPlanStep>): string {
  const changes = steps.filter((step) => step.op !== 'same');

  if (changes.length === 0) {
    return 'The plan changes no resource.';
  }

  return [
    '| Op | Resource |',
    '| --- | --- |',
    ...changes.map((step) => `| \`${step.op}\` | \`${step.urn}\` |`),
  ].join('\n');
}
