import { expect, test } from 'bun:test';
import { QAEmailSchema } from './qa-email-schema';

test('it lowercases an address in the QA domain', () => {
  expect(QAEmailSchema.parse('QA-Heron@QA.versidle.com')).toBe('qa-heron@qa.versidle.com');
});

test.each([
  { email: 'player@example.com' },
  { email: 'player@versidle.com' },
  { email: 'player@notqa.versidle.com' },
  { email: 'player@qa.versidle.com.example.com' },
])('it refuses $email, which is outside the QA domain', (row) => {
  const result = QAEmailSchema.safeParse(row.email);

  expect(result.error?.issues.map((issue) => issue.message)).toStrictEqual([
    'Email is outside qa.versidle.com',
  ]);
});
