import path from 'node:path';
import { z } from 'zod';
import { runInfraPlanCheck } from '../infra/run-infra-plan-check';
import { requireEnvVar } from '../utils/require-env-var';

const result = await runInfraPlanCheck({
  drift: z
    .enum(['success', 'failure', 'skipped'])
    .parse(requireEnvVar('DRIFT', "it holds the drift check's outcome")),
  infraPath: path.resolve(requireEnvVar('INFRA_PATH', 'the check previews the program there')),
  outputPath: requireEnvVar('GITHUB_OUTPUT', 'the outcome goes in the step outputs'),
  summaryPath: requireEnvVar('GITHUB_STEP_SUMMARY', 'the report goes in the step summary'),
});

process.stdout.write(result.output);

process.exitCode = result.exitCode;
