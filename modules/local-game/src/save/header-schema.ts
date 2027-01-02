import { z } from 'zod';
import { SAVED_NAMES } from './constants';

const FileSchema = z.strictObject({
  name: z.enum(SAVED_NAMES),
  length: z.int().nonnegative(),
  sha256: z.string(),
});

const FilesSchema = z.array(FileSchema).length(SAVED_NAMES.length).refine(hasEachOnce);

// The first line of a downloaded save. It names each file once, in the order that the bytes have.
export const HeaderSchema = z.strictObject({ version: z.literal(1), files: FilesSchema });

export type SaveHeader = z.infer<typeof HeaderSchema>;

function hasEachOnce(files: ReadonlyArray<z.infer<typeof FileSchema>>): boolean {
  return new Set(files.map((file) => file.name)).size === files.length;
}
