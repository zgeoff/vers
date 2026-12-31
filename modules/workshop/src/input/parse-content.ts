import { stringifyCanonical } from '@vers/canonical-json';
import type { ContentDocument } from '@vers/rules';
import { buildContentSchema } from '@vers/rules/content';
import { resolveEffectStats } from '@vers/rules/workshop';
import type { PublishedContent } from '../types';
import type { Issue } from './types';

export type ParsedContent =
  | { readonly kind: 'parsed'; readonly document: ContentDocument; readonly canonical: string }
  | { readonly kind: 'invalid'; readonly issues: ReadonlyArray<Issue> };

const stats = resolveEffectStats();
const contentSchema = buildContentSchema(stats, []);

// A publish and a check also hold content to what every published version promised, because players
// keep what they earned from a thing that has since left the content.
export function parseContent(value: unknown, published?: PublishedContent): ParsedContent {
  const own = parseWith(contentSchema, value);

  if (own.kind === 'invalid' || !published) {
    return own;
  }

  const history = { previous: published.earlier, active: [published.live] };
  const kept = parseWith(buildContentSchema(stats, [], history), value);

  if (kept.kind === 'parsed') {
    return kept;
  }

  const message =
    'A counted thing changed whether it trades, or a drop changed the mark it needs, from a version that was published. Add a new name instead.';

  return { kind: 'invalid', issues: [{ path: [], message }] };
}

type Schema = Pick<ReturnType<typeof buildContentSchema>, 'safeParse'>;

function parseWith(schema: Schema, value: unknown): ParsedContent {
  const result = schema.safeParse(value, { jitless: true });

  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.map((part) => (typeof part === 'symbol' ? String(part) : part)),
      message:
        issue.path.length === 0 && issue.code === 'custom'
          ? 'The numbers or IDs contradict each other, or a total is too large to play.'
          : issue.message,
    }));

    return { kind: 'invalid', issues };
  }

  try {
    return { kind: 'parsed', document: result.data, canonical: stringifyCanonical(result.data) };
  } catch {
    return {
      kind: 'invalid',
      issues: [{ path: [], message: 'Use well-formed Unicode in content.' }],
    };
  }
}
