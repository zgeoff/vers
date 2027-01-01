// Finds the error that the test file itself threw: the first frame below its text is in that file. An
// error from a helper starts in the helper, and so does one that a service logs.
export function pickFailedPlace(output: string, file: string) {
  let error: string | null = null;

  for (const line of output.split('\n')) {
    const frame = /^\s+at .*?(?<path>[^\s()]+):(?<line>\d+):\d+\)?$/u.exec(line);
    const path = frame?.groups?.['path'];

    // Bun lists the failed matcher itself above its caller in some runs, as `at toBe (unknown:1:1)`
    if (path === 'unknown') {
      continue;
    }

    if (error !== null && path?.endsWith(`/${file}`) === true) {
      return { path, line: Number(frame?.groups?.['line']), error };
    }

    if (/^(?:error|\w*Error): /u.test(line)) {
      error = line;
    } else if (frame) {
      error = null;
    }
  }

  return null;
}
