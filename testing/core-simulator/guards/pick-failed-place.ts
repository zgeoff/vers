// The first frame in the test file is where it failed. The frames of what called it follow, and the
// error's text is the last one above it: a service may log others.
export function pickFailedPlace(output: string, file: string) {
  let error = '';

  for (const line of output.split('\n')) {
    const frame = /^\s+at .*?(?<path>[^\s()]+):(?<line>\d+):\d+\)?$/u.exec(line);
    const path = frame?.groups?.['path'];

    if (path?.endsWith(`/${file}`) === true) {
      return { path, line: Number(frame?.groups?.['line']), error };
    }

    if (/^(?:error|\w*Error): /u.test(line)) {
      error = line;
    }
  }

  return null;
}
