// The first frame in the test file is where it failed. The frames of what called it follow.
export function pickFailedPlace(output: string, file: string) {
  for (const match of output.matchAll(/^\s+at .*?(?<path>[^\s()]+):(?<line>\d+):\d+\)?$/gmu)) {
    const path = match.groups?.['path'];

    if (path?.endsWith(`/${file}`) === true) {
      return { path, line: Number(match.groups?.['line']) };
    }
  }

  return null;
}
