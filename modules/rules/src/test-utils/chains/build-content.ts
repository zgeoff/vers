import fixture from '../../../chains/content.json';
import { buildContentSchema } from '../../avatar/content/build-content-schema';
import type { ContentDocument } from '../../types';

export function buildContent(content: unknown = fixture.content): ContentDocument {
  return buildContentSchema(fixture.effectStats, []).parse(content, { jitless: true });
}
