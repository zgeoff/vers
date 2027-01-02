import { appendFile } from 'node:fs/promises';
import { formatSummarySection } from '../ci/format-summary-section';
import { formatPlanReport } from './format-plan-report';
import { parsePulumiPlan } from './parse-pulumi-plan';
import { runInfraStack } from './run-infra-stack';
import type { InfraStackResult, PulumiPlan } from './types';

interface InfraPreviewOptions {
  readonly infraPath: string;
  readonly summaryPath: string;
}

interface InfraPreviewResult {
  readonly exitCode: number;
  readonly output: string;
}

export async function runInfraPreview(
  options: Readonly<InfraPreviewOptions>,
): Promise<InfraPreviewResult> {
  const result = await runInfraStack({
    args: ['preview', '--refresh', '--json'],
    infraPath: options.infraPath,
  });

  const plan = parsePulumiPlan(result.stdout);

  if (result.exitCode !== 0 || plan === undefined) {
    const output = formatSummarySection({
      heading: 'Apply plan (prod)',
      language: 'text',
      body: formatPreviewFailure(result, plan),
    });

    await appendFile(options.summaryPath, output);

    return { exitCode: 1, output };
  }

  const output = formatPlanReport(plan.steps);

  await appendFile(options.summaryPath, output);

  return { exitCode: 0, output };
}

function formatPreviewFailure(
  result: Readonly<InfraStackResult>,
  plan: Readonly<PulumiPlan> | undefined,
): string {
  const errors = (plan?.diagnostics ?? [])
    .filter((diagnostic) => diagnostic.severity === 'error')
    .map((diagnostic) => diagnostic.message.trimEnd());

  return [
    result.exitCode === 0
      ? 'the preview printed no plan'
      : `the preview failed (exit ${result.exitCode})`,
    ...errors,
    result.stderr.trimEnd(),
  ]
    .filter((line) => line !== '')
    .join('\n');
}
