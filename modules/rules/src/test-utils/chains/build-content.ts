import fixture from '../../../chains/content.json';
import { buildContentSchema } from '../../avatar/content/build-content-schema';
import { soloFeatureNames } from '../../features.generated';
import type { ContentDocument } from '../../types';

export function buildContent(content: unknown = fixture.content): ContentDocument {
  return buildContentSchema(fixture.effectStats, soloFeatureNames).parse(content, {
    jitless: true,
  });
}
