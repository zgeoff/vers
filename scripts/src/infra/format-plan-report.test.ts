import { expect, test } from 'bun:test';
import { formatPlanReport } from './format-plan-report';

test('it reports a passed plan with a table of the steps that change a resource', () => {
  expect(
    formatPlanReport({
      holds: [],
      outcome: 'apply',
      steps: [
        { op: 'same', urn: 'urn:pulumi:prod::vers-infra::neon:index/project:Project::vers' },
        {
          op: 'update',
          urn: 'urn:pulumi:prod::vers-infra::github:index/issueLabel:IssueLabel::bug',
        },
      ],
    }),
  ).toBe(
    [
      '## Apply plan (prod)',
      '',
      'The guard passed the plan, so the job applies it.',
      '',
      '| Op | Resource |',
      '| --- | --- |',
      '| `update` | `urn:pulumi:prod::vers-infra::github:index/issueLabel:IssueLabel::bug` |',
      '',
    ].join('\n'),
  );
});

test('it reports a held plan with each reason and where to find how to apply it', () => {
  expect(
    formatPlanReport({
      holds: [
        'the preview before this change found drift or an earlier held change',
        'delete urn:pulumi:prod::vers-infra::neon:index/role:Role::reader',
      ],
      outcome: 'held',
      steps: [{ op: 'delete', urn: 'urn:pulumi:prod::vers-infra::neon:index/role:Role::reader' }],
    }),
  ).toBe(
    [
      '## Apply plan (prod)',
      '',
      'The guard held the plan for a person, for these reasons:',
      '',
      '- the preview before this change found drift or an earlier held change',
      '- delete urn:pulumi:prod::vers-infra::neon:index/role:Role::reader',
      '',
      'To apply it, follow "Answer a held apply" in docs/runbooks/infra.md.',
      '',
      '| Op | Resource |',
      '| --- | --- |',
      '| `delete` | `urn:pulumi:prod::vers-infra::neon:index/role:Role::reader` |',
      '',
    ].join('\n'),
  );
});

test('it says when the plan changes no resource', () => {
  expect(
    formatPlanReport({
      holds: [],
      outcome: 'apply',
      steps: [{ op: 'same', urn: 'urn:pulumi:prod::vers-infra::neon:index/project:Project::vers' }],
    }),
  ).toBe(
    [
      '## Apply plan (prod)',
      '',
      'The guard passed the plan, so the job applies it.',
      '',
      'The plan changes no resource.',
      '',
    ].join('\n'),
  );
});
