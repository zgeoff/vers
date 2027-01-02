import { z } from 'zod';
import { SHARED, createAvatarRows } from './create-avatar-rows';
import type { createReportReader } from './create-report-reader';
import type { DueHandler } from './due/types';
import type {
  Feature,
  FeatureContract,
  FeatureDeps,
  InputOf,
  ListedFeature,
  OnlineDeps,
  OnlineFeature,
} from './types';

type Instance = ReturnType<ListedFeature['create']>;

export const reportSubscriptions = new WeakMap<
  Instance,
  (reader: ReturnType<typeof createReportReader>) => () => number
>();

export const dueHandlers = new WeakMap<Instance, DueHandler>();

// a feature that a completely offline game runs too, so its type leaves out the shared rows
export function listFeature<const ID extends string, Row, Contract extends FeatureContract>(
  folder: ID,
  create: (deps: FeatureDeps) => Feature<NoInfer<ID>, Row, Contract>,
): ListedFeature {
  return listOnlineFeature(folder, create);
}

export function listOnlineFeature<const ID extends string, Row, Contract extends FeatureContract>(
  folder: ID,
  create: (deps: OnlineDeps) => OnlineFeature<NoInfer<ID>, Row, Contract>,
): ListedFeature {
  return {
    id: folder,
    create: (deps, file) => {
      const feature = create(deps);

      if (feature.id !== folder) {
        throw new Error('Feature ID must match its folder');
      }

      const instance: Instance = {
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
          const shared = createAvatarRows(file, folder, SHARED, feature.rowSchema);
          const player = { avatarID: sent.avatarID, goods, rows, shared, readCompletion };

          const answer = await call(player, parsed.data);

          return { kind: 'answered', answer: z.json().parse(output.parse(answer)) };
        },
      };

      const onReport = feature.onReport;

      if (onReport) {
        reportSubscriptions.set(instance, (reader) =>
          reader.register({
            id: feature.id,
            figures: feature.figures,
            rowSchema: feature.rowSchema,
            onReport,
          }),
        );
      }

      const onDue = feature.onDue;

      if (onDue) {
        dueHandlers.set(instance, async (owner, id) => {
          const rows = createAvatarRows(file, folder, owner, feature.rowSchema);
          const row = rows.read(id);

          if (row !== null) {
            await onDue(id, row, { avatarID: owner === SHARED ? null : owner, rows });
          }
        });
      }

      return instance;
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
