import type { z } from 'zod';
import type { featureAnswerSchema } from './feature-answer-schema';
import type { featureCallSchema } from './feature-call-schema';

export type FeatureCall = z.output<typeof featureCallSchema>;

export type FeatureAnswer = z.output<typeof featureAnswerSchema>;
