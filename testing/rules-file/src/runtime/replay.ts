import { main } from '@vers/service-replay';
import { readRules } from '../read-rules';
import { runFixtures } from '../run-fixtures';

const [file] = Bun.argv.slice(2);

if (file === undefined || typeof main !== 'function') {
  throw new Error('Expected a rules file and replay entry point');
}

const source = await Bun.file(file).text();
const rules = await readRules(source);

console.log(JSON.stringify(runFixtures(rules)));
