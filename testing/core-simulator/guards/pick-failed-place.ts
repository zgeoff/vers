// Finds the error that the test file itself threw: the first frame below its text that has a source
// file is in that file. An error from a helper starts in the helper, and so does one that a service
// logs.
export function pickFailedPlace(output: string, file: string) {
  let error: string | null = null;

  for (const line of output.split('\n')) {
    const frame = /^\s+at .*?(?<path>[^\s()]+):(?<line>\d+):\d+\)?$/u.exec(line);
    const path = frame?.groups?.['path'];

    if (error !== null && path?.endsWith(`/${file}`) === true) {
      return { path, line: Number(frame?.groups?.['line']), error };
    }

    // bun sometimes prints the matcher's own frame first, as `at toBeNull (unknown:1:1)`, and it has
    // no source file, so it says nothing about where the error started
    const hasSource = path?.startsWith('/') === true;

    if (/^(?:error|\w*Error): /u.test(line)) {
      error = line;
    } else if (hasSource) {
      error = null;
    }
  }

  return null;
}
