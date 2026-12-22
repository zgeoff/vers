import { expect, test } from 'bun:test';
import { OpenAPIGenerator, openapi } from '@orpc/openapi';
import { ZodToJsonSchemaConverter } from '@orpc/zod';
import * as z from 'zod';
import { authedRoute } from './authed-route';

test('it declares UNAUTHORIZED and FORBIDDEN responses on a procedure built from authedRoute', async () => {
  const contract = {
    getThing: authedRoute
      .meta(openapi({ method: 'GET', path: '/thing' }))
      .output(z.object({ id: z.string() })),
  };

  const generator = new OpenAPIGenerator({
    converters: [new ZodToJsonSchemaConverter()],
  });

  const document = await generator.generate(contract, {
    base: { info: { title: 'test', version: '0.0.0' } },
  });

  const responses = document.paths?.['/thing']?.get?.responses;

  expect(Object.keys(responses ?? {})).toIncludeAllMembers(['401', '403']);
});
