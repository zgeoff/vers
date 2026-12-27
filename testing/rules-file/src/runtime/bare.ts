import { readFileSync, writeFileSync } from 'node:fs';
import { SourceTextModule, createContext } from 'node:vm';

const context = createContext({ TextEncoder }, { codeGeneration: { strings: false, wasm: false } });
const [rules, fixtures, output] = process.argv.slice(2);

if (rules === undefined || fixtures === undefined || output === undefined) {
  throw new Error('Expected rules and fixtures');
}

const program = new SourceTextModule(
  "import * as rules from 'rules';import {runFixtures} from 'fixtures';export default JSON.stringify(runFixtures(rules));",
  { context },
);

await program.link((name) => {
  const path = name === 'rules' ? rules : fixtures;

  return new SourceTextModule(readFileSync(path, 'utf8'), { context });
});

await program.evaluate();

const result: unknown = Reflect.get(program.namespace, 'default');

if (typeof result !== 'string') {
  throw new TypeError('Expected the VM result');
}

writeFileSync(output, result);
