import { ORPCError } from '@orpc/client';
import { isRecord } from '@zgeoff/std';

// What stands in the way, in the words of the workshop's core, one line for each problem.
export function readProblems(error: Error): Array<string> {
  const data: unknown = error instanceof ORPCError ? error.data : undefined;

  if (!isRecord(data)) {
    return [error.message];
  }

  const lines = [
    ...readTexts(data['issues'], 'message', readPath),
    ...readTexts(data['failures'], 'reason', readWhere),
  ];

  if (lines.length > 0) {
    return lines;
  }

  return typeof data['reason'] === 'string' ? [data['reason']] : [error.message];
}

function readTexts(
  entries: unknown,
  field: string,
  readPlace: (entry: Record<string, unknown>) => string,
) {
  if (!Array.isArray(entries)) {
    return [];
  }

  return entries.flatMap((entry: unknown) => {
    if (!isRecord(entry) || typeof entry[field] !== 'string') {
      return [];
    }

    const place = readPlace(entry);

    return [place === '' ? entry[field] : `${place}: ${entry[field]}`];
  });
}

function readPath(issue: Record<string, unknown>) {
  return Array.isArray(issue['path']) ? issue['path'].join('.') : '';
}

function readWhere(failure: Record<string, unknown>) {
  const where = failure['where'];

  return isRecord(where) ? Object.values(where).join(', ') : '';
}
