import type { PulumiPlanStep } from './types';

// the job's log and summary are public, so the report names each step's op and URN, never a
// resource's state
export function formatPlanReport(steps: ReadonlyArray<PulumiPlanStep>): string {
  return ['## Apply plan (prod)', '', formatSteps(steps), ''].join('\n');
}

function formatSteps(steps: ReadonlyArray<PulumiPlanStep>): string {
  // a preview with a refresh lists a `refresh` step for every resource, and plans what it found
  // changed as a step of its own
  const changes = steps.filter((step) => step.op !== 'same' && step.op !== 'refresh');

  if (changes.length === 0) {
    return 'The plan changes no resource.';
  }

  return [
    '| Op | Resource |',
    '| --- | --- |',
    ...changes.map((step) => `| \`${step.op}\` | \`${step.urn}\` |`),
  ].join('\n');
}
