import { oc } from '@orpc/contract';
import { featureAnswerSchema } from './feature-answer-schema';
import { featureCallSchema } from './feature-call-schema';

const callFeature = oc
  .errors({ UNAUTHORIZED: {}, SERVICE_UNAVAILABLE: {} })
  .input(featureCallSchema)
  .output(featureAnswerSchema);

export const contract = { players: { callFeature } };
