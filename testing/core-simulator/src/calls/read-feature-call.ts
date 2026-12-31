import { createFeatureClient } from '@vers/device-http';
import type { FeatureAnswer, FeatureCall } from '@vers/feature-contract';
import { readAnswer } from './read-answer.ts';
import type { Peer } from './types.ts';

export function readFeatureCall(peer: Peer, sent: FeatureCall): Promise<FeatureAnswer> {
  return readAnswer(peer, (options) => createFeatureClient(options).call(sent));
}
