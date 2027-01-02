import path from 'node:path';
import { runInfraPreview } from '../infra/run-infra-preview';
import { requireEnvVar } from '../utils/require-env-var';

const result = await runInfraPreview({
  infraPath: path.resolve(requireEnvVar('INFRA_PATH', 'the step previews the program there')),
  summaryPath: requireEnvVar('GITHUB_STEP_SUMMARY', 'the report goes in the step summary'),
});

process.stdout.write(result.output);

process.exitCode = result.exitCode;
