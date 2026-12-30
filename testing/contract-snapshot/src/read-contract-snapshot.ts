import type { RouterContract } from '@orpc/contract';
import { OpenAPIGenerator } from '@orpc/openapi';
import { ZodToJsonSchemaConverter } from '@orpc/zod';

export async function readContractSnapshot(
  title: string,
  contract: RouterContract,
): Promise<string> {
  const generator = new OpenAPIGenerator({ converters: [new ZodToJsonSchemaConverter()] });

  const document = await generator.generate(contract, {
    base: { info: { title, version: '1' } },
  });

  return JSON.stringify(document);
}
