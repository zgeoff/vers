import { toSettledResult } from '@zgeoff/std';
import { z } from 'zod';
import { hashBytes } from './hash-bytes';
import { HeaderSchema } from './header-schema';
import type { SavedFile } from './types';

type Unpacked =
  | { readonly kind: 'unpacked'; readonly files: ReadonlyArray<SavedFile> }
  | { readonly kind: 'refused'; readonly why: 'damaged' | 'newer' | 'not-a-save' };

const LINE_FEED = 10;
const VersionSchema = z.object({ version: z.int().positive() });

// The files of a downloaded save, once each length and each hash agrees with the header.
export async function unpackSave(file: Blob): Promise<Unpacked> {
  const magic = await file.slice(0, 2).bytes();

  if (magic.toHex() !== '1f8b') {
    return { kind: 'refused', why: 'not-a-save' };
  }

  const unzipped = new Response(file.stream().pipeThrough(new DecompressionStream('gzip')));

  const plain = await toSettledResult(unzipped.bytes());

  if (plain.status === 'rejected') {
    return { kind: 'refused', why: 'damaged' };
  }

  const bytes = plain.value;
  const headerLength = bytes.indexOf(LINE_FEED);
  const header = parseLine(bytes.subarray(0, Math.max(0, headerLength)));
  const version = VersionSchema.safeParse(header);

  if (!version.success) {
    return { kind: 'refused', why: 'not-a-save' };
  }

  if (version.data.version > 1) {
    return { kind: 'refused', why: 'newer' };
  }

  const parsed = HeaderSchema.safeParse(header);

  if (!parsed.success) {
    return { kind: 'refused', why: 'damaged' };
  }

  const files: Array<SavedFile> = [];
  let at = headerLength + 1;

  for (const named of parsed.data.files) {
    const own = bytes.slice(at, at + named.length);

    at += named.length;

    if (own.length !== named.length || (await hashBytes(own)) !== named.sha256) {
      return { kind: 'refused', why: 'damaged' };
    }

    files.push({ name: named.name, bytes: own });
  }

  return at === bytes.length ? { kind: 'unpacked', files } : { kind: 'refused', why: 'damaged' };
}

function parseLine(line: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(line));
  } catch {
    return null;
  }
}
