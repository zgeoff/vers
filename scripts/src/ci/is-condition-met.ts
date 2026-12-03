import { Evaluator, Lexer, Parser, data } from '@actions/expressions';
import type { FunctionDefinition } from '@actions/expressions/funcs/info';
import { truthy } from '@actions/expressions/result';
import invariant from 'tiny-invariant';
import type { WorkflowJob } from './types';

const STATUS_CALL = /\b(?:always|cancelled|failure|success)\s*\(/iu;

// the check reads a run that a push to main started, unless the caller names another event
export function isConditionMet(
  job: WorkflowJob,
  results: Map<string, string>,
  eventName = 'push',
): boolean {
  const needResults = new Map(
    job.needs.map((need) => {
      const result = results.get(need);

      invariant(result !== undefined, `${need} has no result before ${job.condition} reads it`);

      return [need, result];
    }),
  );

  const statusFunctions = new Map([
    ...buildStatusFunctions([...needResults.values()]),
    ['fromjson', buildPickTestsFunction()],
  ]);

  // GitHub adds success() to an `if:` that calls no status function
  const expression = STATUS_CALL.test(job.condition)
    ? job.condition
    : `success() && (${job.condition})`;

  const lexed = new Lexer(expression).lex();

  const parsed = new Parser(
    lexed.tokens,
    ['needs', 'github'],
    [...statusFunctions.values()],
  ).parse();

  const needs = new data.Dictionary(
    ...[...needResults].map(([need, result]) => ({
      key: need,
      value: new data.Dictionary({ key: 'result', value: new data.StringData(result) }),
    })),
  );

  const github = new data.Dictionary(
    { key: 'event_name', value: new data.StringData(eventName) },
    { key: 'ref', value: new data.StringData('refs/heads/main') },
  );

  const context = new data.Dictionary(
    { key: 'needs', value: needs },
    { key: 'github', value: github },
  );

  const result = new Evaluator(parsed, context, statusFunctions).evaluate();

  return truthy(result);
}

function buildStatusFunctions(needResults: Array<string>): Map<string, FunctionDefinition> {
  const statuses: Record<string, boolean> = {
    always: true,

    // neither a job that its own concurrency group cancels nor a job that times out cancels the
    // run, so cancelled() stays false for the rest of it
    cancelled: false,
    failure: needResults.includes('failure'),
    success: needResults.every((result) => result === 'success'),
  };

  return new Map(
    Object.entries(statuses).map(([name, status]): [string, FunctionDefinition] => [
      name,
      { name, minArgs: 0, maxArgs: 0, call: () => new data.BooleanData(status) },
    ]),
  );
}

// the slow tests that pick-tests chooses, which `slow-tests` in .github/ci.yml names; the check
// reads each as running, because it tests what a job does after a need's result, not which tests run
const SLOW_TEST_JOBS = ['e2e', 'images'];

// the check holds no job outputs, so fromJSON reads the pick-tests output as every slow test running
function buildPickTestsFunction(): FunctionDefinition {
  return {
    name: 'fromJSON',
    minArgs: 1,
    maxArgs: 1,
    call: () =>
      new data.Dictionary(
        ...SLOW_TEST_JOBS.map((job) => ({ key: job, value: new data.BooleanData(true) })),
      ),
  };
}
