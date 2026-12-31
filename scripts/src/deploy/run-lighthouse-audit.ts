import lighthouse from 'lighthouse';
import type { LighthouseScores } from './find-lighthouse-finding';
import { runUntilLighthouseMeasures } from './run-until-lighthouse-measures';
import type { LighthouseRun } from './run-until-lighthouse-measures';
import { withChrome } from './with-chrome';

export function runLighthouseAudit(url: string): Promise<LighthouseScores> {
  return runUntilLighthouseMeasures(() => runLighthouseOnce(url));
}

// no sandbox: the GitHub runner's Chrome runs as root, where the sandbox refuses to start
const CHROME_FLAGS = ['--headless=new', '--no-sandbox'];

function runLighthouseOnce(url: string): Promise<LighthouseRun> {
  return withChrome({ chromeFlags: CHROME_FLAGS }, async (port) => {
    const result = await lighthouse(url, {
      logLevel: 'error',
      onlyCategories: ['performance'],
      output: 'json',
      port,
    });

    return {
      performance: result?.lhr.categories['performance']?.score ?? null,
      runtimeErrorCode: result?.lhr.runtimeError?.code ?? null,
    };
  });
}
