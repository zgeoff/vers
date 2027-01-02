import { buildGoldContent } from '@vers/rules/fixtures';

type Content = ReturnType<typeof buildGoldContent>;

// The shared content with a short wait before each fight. A player waits five seconds, and a journey
// that plays a few fights would spend most of its time on that.
export function buildQuickContent(): Content {
  const content = buildGoldContent();

  return { ...content, activities: content.activities.map(buildQuickActivity) };
}

function buildQuickActivity(activity: Content['activities'][number]) {
  return { ...activity, startCostMs: 1000 };
}
