import { hashBytes } from './hash-bytes';
import type { SaveHeader } from './header-schema';
import type { SavedFile } from './types';

// A downloaded save. It is the header as one line of JSON, a line feed, then each file's bytes, all
// compressed with gzip.
export async function packSave(files: ReadonlyArray<SavedFile>): Promise<Blob> {
  const header: SaveHeader = {
    version: 1,
    files: await Promise.all(
      files.map(async (file) => ({
        name: file.name,
        length: file.bytes.length,
        sha256: await hashBytes(file.bytes),
      })),
    ),
  };

  const plain = new Blob([JSON.stringify(header), '\n', ...files.map((file) => file.bytes)]);

  const packed = plain.stream().pipeThrough(new CompressionStream('gzip'));

  return new Response(packed).blob();
}
