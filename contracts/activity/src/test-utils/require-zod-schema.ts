import type { AnySchema } from '@orpc/contract';
import invariant from 'tiny-invariant';
import * as z from 'zod';

export function requireZodSchema(schemas: ReadonlyArray<AnySchema> | undefined): z.ZodType {
  const schema = schemas?.[0];

  invariant(schema instanceof z.ZodType, 'the procedure declares no zod schema');

  return schema;
}
