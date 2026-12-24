import { stat } from 'node:fs/promises';
import { Glob } from 'bun';
import { collectDocPaths } from '../docs/collect-doc-paths';

const DOC_GLOBS = ['AGENTS.md', 'README.md', 'docs/**/*.md', '.agents/skills/*/SKILL.md'];
const DESIGN_FOLDER = 'docs/design/';
const missing: Array<string> = [];

for (const pattern of DOC_GLOBS) {
  for await (const docPath of new Glob(pattern).scan({ cwd: process.cwd(), dot: true })) {
    // a design names folders that nobody has built yet
    if (docPath.startsWith(DESIGN_FOLDER)) {
      continue;
    }

    const markdown = await Bun.file(docPath).text();

    for (const reference of collectDocPaths(markdown, docPath)) {
      if (!(await Bun.file(reference.path).exists()) && !(await probeDirectory(reference.path))) {
        missing.push(`${docPath}:${reference.line}: ${reference.path}`);
      }
    }
  }
}

if (missing.length > 0) {
  console.error(`doc-paths: ${missing.length} missing path(s)\n${missing.join('\n')}`);
  process.exit(1);
}

console.log('doc-paths: clean');

async function probeDirectory(candidate: string): Promise<boolean> {
  try {
    const info = await stat(candidate);

    return info.isDirectory();
  } catch {
    return false;
  }
}
