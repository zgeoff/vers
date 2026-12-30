import { buildContentSchema } from '@vers/avatar/content';
import fixture from '../../../chains/content.json';
import type { ContentDocument } from '../../types';

export function buildContent(content: unknown = fixture.content): ContentDocument {
  return buildContentSchema(fixture.effectStats, []).parse(content, { jitless: true });
}
