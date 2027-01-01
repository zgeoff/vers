import { parseContent } from '@vers/play/content-check';
import type { ParsedContent } from '@vers/play/content-check';
import { createInputError } from './create-input-error';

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
