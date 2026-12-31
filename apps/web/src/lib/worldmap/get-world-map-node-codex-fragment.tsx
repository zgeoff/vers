import { createServerFn } from '@tanstack/react-start';
import { createCompositeComponent } from '@tanstack/react-start/rsc';
import { NodeCodex } from '@vers/game-client/codex';
import * as z from 'zod';

const GetWorldMapNodeCodexFragmentInputSchema = z.object({ difficulty: z.number() });

export const getWorldMapNodeCodexFragment = createServerFn({ method: 'GET' })
  .validator((input: unknown) => GetWorldMapNodeCodexFragmentInputSchema.parse(input))
  .handler(async (ctx) => {
    const source = await createCompositeComponent(() => (
      <NodeCodex difficulty={ctx.data.difficulty} />
    ));

    return { source };
  });
