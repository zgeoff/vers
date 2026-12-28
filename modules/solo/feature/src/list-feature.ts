import { z } from 'zod';
import { createAvatarRows } from './create-avatar-rows';
import type { Feature, FeatureContract, FeatureDeps, InputOf, ListedFeature } from './types';

export function listFeature<const ID extends string, Row, Contract extends FeatureContract>(
  folder: ID,
  create: (deps: FeatureDeps) => Feature<NoInfer<ID>, Row, Contract>,
): ListedFeature {
  return {
    id: folder,
    create: (deps, file) => {
      const feature = create(deps);

      if (feature.id !== folder) {
        throw new Error('Feature ID must match its folder');
      }

      return {
        names: Object.keys(feature.contract),
        serve: async (_player, sent, goods, readCompletion) => {
          const call = feature.calls[sent.name];
          const procedure = feature.contract[sent.name];

          if (!Object.hasOwn(feature.contract, sent.name) || !procedure || !call) {
            return { kind: 'no-such-call' };
          }

          const input = procedure['~orpc'].inputSchemas?.[0];
          const output = procedure['~orpc'].outputSchemas?.[0];

          if (
            !isInputSchema(feature.contract, sent.name, input) ||
            !(output instanceof z.ZodType)
          ) {
            throw new TypeError('Expected zod schemas');
          }

          const parsed = input.safeParse(sent.input);

          if (!parsed.success) {
            return { kind: 'bad-input' };
          }

          const rows = createAvatarRows(file, folder, sent.avatarID, feature.rowSchema);
          const player = { avatarID: sent.avatarID, goods, rows, readCompletion };

          const answer = await call(player, parsed.data);

          return { kind: 'answered', answer: z.json().parse(output.parse(answer)) };
        },
      };
    },
  };
}

function isInputSchema<Contract extends FeatureContract>(
  contract: Contract,
  name: string,
  input: unknown,
): input is z.ZodType<InputOf<Contract[string]>> {
  return input instanceof z.ZodType && input === contract[name]?.['~orpc'].inputSchemas?.[0];
}
