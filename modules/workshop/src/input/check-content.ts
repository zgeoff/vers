import { createInputError } from './create-input-error';
import { parseContent } from './parse-content';
import type { ParsedContent } from './parse-content';

export function checkContent(
  value: unknown,
  field = 'content',
): Extract<ParsedContent, { kind: 'parsed' }> {
  const parsed = parseContent(value);

  if (parsed.kind === 'invalid') {
    throw createInputError(
      parsed.issues.map((issue) => ({ ...issue, path: [field, ...issue.path] })),
    );
  }

  return parsed;
}
