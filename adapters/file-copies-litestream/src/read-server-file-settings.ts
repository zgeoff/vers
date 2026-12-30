import { isAbsolute } from 'node:path';
import { z } from 'zod';

type Command =
  | { readonly kind: 'restore'; readonly at: string | null }
  | { readonly kind: 'start' };

type ServerFileSettings =
  | { readonly kind: 'refused'; readonly field: string; readonly message: string }
  | { readonly kind: 'settings'; readonly path: string; readonly command: Command };

const schema = z.object({
  FILE: z.string().refine(isAbsolute, 'is not an absolute path'),
  COPIES_URL: z.url({ protocol: /^s3$/u, message: 'is not an s3:// URL' }),
  LITESTREAM_ACCESS_KEY_ID: z.string().min(1),
  LITESTREAM_SECRET_ACCESS_KEY: z.string().min(1),
});

export function readServerFileSettings(
  words: ReadonlyArray<string>,
  environment: Readonly<Record<string, string | undefined>>,
): ServerFileSettings {
  const command = parseCommand(words);

  if (command === null) {
    return {
      kind: 'refused',
      field: 'command',
      message: 'expected: server-file start | server-file restore [--at 2026-12-30T20:15:00Z]',
    };
  }

  const parsed = schema.safeParse(environment);

  if (!parsed.success) {
    const [first] = parsed.error.issues;

    return {
      kind: 'refused',
      field: String(first?.path[0]),
      message: first?.message ?? 'invalid setting',
    };
  }

  return { kind: 'settings', path: parsed.data.FILE, command };
}

function parseCommand(words: ReadonlyArray<string>): Command | null {
  const [name, option, at] = words;

  if (words.length === 1 && name === 'start') {
    return { kind: 'start' };
  }

  if (words.length === 1 && name === 'restore') {
    return { kind: 'restore', at: null };
  }

  if (words.length === 3 && name === 'restore' && option === '--at') {
    const parsed = z.iso.datetime().safeParse(at);

    return parsed.success ? { kind: 'restore', at: parsed.data } : null;
  }

  return null;
}
