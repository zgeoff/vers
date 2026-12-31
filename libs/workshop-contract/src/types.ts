import type { InferContractRouterInputs, InferContractRouterOutputs } from '@orpc/contract';
import type { z } from 'zod';
import type { contract } from './contract';
import type { buildSchema } from './fights/build-schema';
import type { estimateSchema, figuresSchema } from './fights/figures-schema';

type Inputs = InferContractRouterInputs<typeof contract>;

type Outputs = InferContractRouterOutputs<typeof contract>;

export type Content = Outputs['content']['pull'];

export type Estimate = z.output<typeof estimateSchema>;

export type Figures = z.output<typeof figuresSchema>;

export type WorkshopBuild = z.output<typeof buildSchema>;

export type PlayInput = Inputs['fight']['play'];

export type PlayAnswer = Outputs['fight']['play'];

export type CompareAnswer = Outputs['fight']['compare'];

export type ExplainAnswer = Outputs['fight']['explain'];

export type SweepInput = Inputs['fight']['sweep'];

export type SweepAnswer = Outputs['fight']['sweep'];

export type ShowAnswer = Outputs['content']['show'];

export type CheckAnswer = Outputs['content']['check'];
