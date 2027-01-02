import { appendFileSync } from 'node:fs';
import { requireEnvVar } from '../utils/require-env-var';
import { buildRemovalRuns } from '../walls/build-removal-runs';
import { readToyFolders } from '../walls/read-toy-folders';

const runs = JSON.stringify(buildRemovalRuns(readToyFolders('.')));

appendFileSync(
  requireEnvVar('GITHUB_OUTPUT', 'the removals go in the step outputs'),
  `removals=${runs}\n`,
);
