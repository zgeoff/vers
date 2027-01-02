import { expect, test } from 'bun:test';
import { formatPlanReport } from './format-plan-report';

test('it reports a table of the steps that change a resource', () => {
  expect(
    formatPlanReport([
      { op: 'same', urn: 'urn:pulumi:prod::vers-infra::neon:index/project:Project::vers' },
      { op: 'update', urn: 'urn:pulumi:prod::vers-infra::github:index/issueLabel:IssueLabel::bug' },
      { op: 'delete', urn: 'urn:pulumi:prod::vers-infra::neon:index/role:Role::reader' },
    ]),
  ).toBe(
    [
      '## Apply plan (prod)',
      '',
      '| Op | Resource |',
      '| --- | --- |',
      '| `update` | `urn:pulumi:prod::vers-infra::github:index/issueLabel:IssueLabel::bug` |',
      '| `delete` | `urn:pulumi:prod::vers-infra::neon:index/role:Role::reader` |',
      '',
    ].join('\n'),
  );
});

test('it leaves the refresh steps out of the table', () => {
  expect(
    formatPlanReport([
      { op: 'refresh', urn: 'urn:pulumi:prod::vers-infra::neon:index/role:Role::reader' },
      { op: 'delete', urn: 'urn:pulumi:prod::vers-infra::neon:index/role:Role::reader' },
    ]),
  ).toBe(
    [
      '## Apply plan (prod)',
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
    formatPlanReport([
      { op: 'refresh', urn: 'urn:pulumi:prod::vers-infra::neon:index/project:Project::vers' },
      { op: 'same', urn: 'urn:pulumi:prod::vers-infra::neon:index/project:Project::vers' },
    ]),
  ).toBe(['## Apply plan (prod)', '', 'The plan changes no resource.', ''].join('\n'));
});
