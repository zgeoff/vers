const CALLS_SHOWN = 12;

// What a run printed, with the browser calls only where they help: the last ones before each failed
// test, which name the step that a test hung on.
export function formatRunOutput(output: string): string {
  const shown: Array<string> = [];
  let calls: Array<string> = [];

  for (const line of output.split('\n')) {
    if (line.includes(' pw:api ')) {
      calls.push(line);
    } else {
      if (line.startsWith('(fail)')) {
        shown.push(...calls.slice(-CALLS_SHOWN));
      }

      if (line.startsWith('(fail)') || line.startsWith('(pass)')) {
        calls = [];
      }

      shown.push(line);
    }
  }

  return shown.join('\n');
}
