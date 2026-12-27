import { buildContentSchema } from '@vers/avatar/content';
import fixture from '../../chains/content.json';
import type { ContentDocument } from '../types';

export function buildContent(): ContentDocument {
  return buildContentSchema(fixture.effectStats, []).parse(fixture.content, { jitless: true });
}
