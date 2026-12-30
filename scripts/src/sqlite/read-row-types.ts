import { openFile } from '@vers/sqlite';
import type { Engine, FileShape } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { format } from 'oxfmt';
import { z } from 'zod';
import { owners } from '../walls/constants';

const types = {
  INTEGER: 'number',
  INT: 'number',
  REAL: 'number',
  TEXT: 'string',
  BLOB: 'Uint8Array',
  ANY: 'number | string | Uint8Array',
};

// Keep Kysely in modules/sqlite. These private declarations match its ColumnType for writes.
const generated = `interface Generated<T> {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
}`;

const computed = `interface GeneratedAlways<T> {
  readonly __select__: T;
  readonly __insert__: never;
  readonly __update__: never;
}`;

const column = z.object({
  name: z.string(),
  type: z.enum(['INTEGER', 'INT', 'REAL', 'TEXT', 'BLOB', 'ANY']),
  required: z.number(),
  rowid: z.number(),
  literal: z.string().nullable(),
  hidden: z.number(),
});

export async function readRowTypes(shape: FileShape) {
  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, shape);

  if (opened.kind !== 'opened') {
    throw new Error(`Cannot generate rows for ${shape.name}`);
  }

  const groups = new Map(
    owners[shape.name].map((owner) => [
      owner,
      { rows: new Array<string>(), helpers: new Set<string>() },
    ]),
  );

  try {
    const tables = engine.all(
      `SELECT name, strict FROM pragma_table_list
       WHERE schema='main' AND type='table' AND name!='process' AND name NOT GLOB 'sqlite_*'
       ORDER BY name`,
      [],
    );

    for (const table of tables) {
      const name = String(table['name']);
      const group = groups.get(name.split('_')[0] ?? '');

      if (!group || !name.includes('_')) {
        throw new Error(`Missing table owner for ${name} in ${shape.name}`);
      }

      if (table['strict'] !== 1) {
        throw new Error(`Make ${name} STRICT in ${shape.name}`);
      }

      const columns = engine.all(
        `SELECT name, type, "notnull" AS required, hidden,
         dflt_value AS literal,
         (pk=1 AND type='INTEGER' AND NOT EXISTS
           (SELECT 1 FROM pragma_index_list(?, 'main') WHERE origin='pk')) AS rowid
         FROM pragma_table_xinfo(?, 'main') ORDER BY cid`,
        [name, name],
      );

      const parsed = z.array(column).parse(columns);
      const defaults = probeDefaults(engine, name, parsed);

      const fields = parsed.map((field) => {
        const nullable = field.required === 1 || field.rowid === 1 ? '' : ' | null';
        const value = `${types[field.type]}${nullable}`;
        const key = JSON.stringify(field.name);

        if (field.hidden === 2 || field.hidden === 3) {
          group.helpers.add(computed);

          return `${key}: GeneratedAlways<${value}>;`;
        }

        if (field.rowid === 1 || defaults.has(field)) {
          group.helpers.add(generated);

          return `${key}: Generated<${value}>;`;
        }

        return `${key}: ${value};`;
      });

      group.rows.push(`${JSON.stringify(name)}: {\n${fields.join('\n')}\n};`);
    }
  } finally {
    opened.file.close();
  }

  const sources: Record<string, string> = {};

  for (const [owner, { rows, helpers }] of groups) {
    const name = `${owner.charAt(0).toUpperCase()}${owner.slice(1)}Tables`;
    const body = rows.join(' ');

    const source =
      rows.length === 0
        ? `export type ${name} = object;`
        : `${[...helpers].join('\n')}\n\nexport interface ${name} { ${body} }`;

    const result = await format(`${owner}.generated.ts`, source, {
      singleQuote: true,
      printWidth: 100,
    });

    if (result.errors.length > 0) {
      throw new Error(`Cannot format ${name}`);
    }

    sources[owner] = result.code;
  }

  return sources;
}

function probeDefaults(
  engine: Engine,
  name: string,
  columns: ReadonlyArray<z.infer<typeof column>>,
) {
  const defaults = new Set(
    columns.filter((field) => field.rowid === 0 && probeDefault(engine, field)),
  );

  if (defaults.size === 0) {
    return defaults;
  }

  const schema = engine.all("SELECT sql FROM main.sqlite_schema WHERE type='table' AND name=?", [
    name,
  ])[0]?.['sql'];

  if (typeof schema !== 'string') {
    defaults.clear();

    return defaults;
  }

  if (!/\bcheck\b/iu.test(schema) && columns.every((field) => field.hidden === 0)) {
    return defaults;
  }

  const constraints = collectConstraints(schema, columns);

  for (const field of defaults) {
    if (constraints.dependent.has(normalizeIdentifier(field.name))) {
      defaults.delete(field);
    }
  }

  const supplied = columns.filter((field) => !defaults.has(field));

  if (defaults.size > 0 && !probeChecks(constraints.probeSchema, name, supplied)) {
    defaults.clear();
  }

  return defaults;
}

function probeDefault(engine: Engine, field: z.infer<typeof column>) {
  if (field.literal === null || !isLiteral(field.literal)) {
    return false;
  }

  engine.all(
    `CREATE TEMP TABLE default_probe(value ${field.type} NOT NULL DEFAULT ${field.literal}\n) STRICT`,
    [],
  );

  try {
    return probeInsert(
      engine,
      `INSERT INTO temp.default_probe DEFAULT VALUES RETURNING
      (typeof(value) NOT IN ('integer','real') OR value BETWEEN -9007199254740991 AND 9007199254740991) AS usable`,
    );
  } finally {
    engine.all('DROP TABLE temp.default_probe', []);
  }
}

function isLiteral(source: string) {
  const tokens = /'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|--[^\n]*|\/\*.*?\*\//gsu;
  const whitespace = /^[ \t\n\r\f\uFEFF]+|[ \t\n\r\f\uFEFF]+$/gu;

  let literal = source
    .replaceAll(tokens, (token) => (token.startsWith('--') || token.startsWith('/*') ? ' ' : token))
    .replaceAll(whitespace, '');

  while (literal.startsWith('(') && literal.endsWith(')')) {
    literal = literal.slice(1, -1).replaceAll(whitespace, '');
  }

  if (/^(?:null|current_date|current_time|current_timestamp)$/iu.test(literal)) {
    return false;
  }

  const constant =
    /^(?:'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|x'(?:[0-9a-f]{2})*'|[a-z_\u0080-\u{10FFFF}][\w$\u0080-\u{10FFFF}]*)$/iu;

  const numeric = /^[+-]?[ \t\r\n\f]*(?:0x[0-9a-f]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/iu;

  return (
    constant.test(literal) || numeric.test(literal.replaceAll(/(?<=[0-9a-f])_(?=[0-9a-f])/giu, ''))
  );
}

function probeInsert(engine: Engine, sql: string) {
  try {
    return engine.all(sql, [])[0]?.['usable'] === 1;
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error.code === 'SQLITE_ERROR' || String(error.code).startsWith('SQLITE_CONSTRAINT'))
    ) {
      return false;
    }

    throw error;
  }
}

function collectConstraints(schema: string, columns: ReadonlyArray<z.infer<typeof column>>) {
  const expressions = collectExpressions(schema, columns);

  const sourcesByName = new Map<string, Set<string>>();

  for (const expression of expressions) {
    if (expression.generated) {
      sourcesByName.set(normalizeIdentifier(expression.generated.name), expression.references);
    }
  }

  const dependent = new Set<string>();

  const defaultNames = new Set(
    columns
      .filter((field) => field.literal !== null)
      .map((field) => normalizeIdentifier(field.name)),
  );

  let probeSchema = schema;

  for (const expression of expressions.toReversed()) {
    const field = expression.generated;

    if (
      field?.type === 'ANY' &&
      field.required === 0 &&
      /^\s*coalesce\s*\(\s*\w+\s*(?:,\s*\w+\s*)+\)\s*$/iu.test(
        schema.slice(expression.start, expression.end),
      )
    ) {
      continue;
    }

    const inputs = new Set<string>();
    const pending = new Set(expression.references);

    for (const name of pending) {
      const sources = sourcesByName.get(name);

      if (sources) {
        for (const source of sources) {
          pending.add(source);
        }
      } else {
        inputs.add(name);
      }
    }

    if (inputs.size > 1) {
      for (const name of inputs) {
        dependent.add(name);
      }
    }

    // A placeholder can fail a check that doesn't constrain any default under test.
    if (
      !field &&
      inputs.size > 0 &&
      (inputs.size > 1 || ![...inputs].some((name) => defaultNames.has(name)))
    ) {
      probeSchema = `${probeSchema.slice(0, expression.start)}1${probeSchema.slice(expression.end)}`;
    }
  }

  return { dependent, probeSchema };
}

interface Expression {
  start: number;
  end: number;
  references: Set<string>;
  generated: z.infer<typeof column> | undefined;
}

function collectExpressions(schema: string, columns: ReadonlyArray<z.infer<typeof column>>) {
  const computedFields = columns.filter((field) => field.hidden !== 0);

  const names = new Set([
    'rowid',
    'oid',
    '_rowid_',
    ...columns.map((field) => normalizeIdentifier(field.name)),
  ]);

  const pattern =
    /\uFEFF|--[^\n]*|\/\*.*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|[\w$\u0080-\u{10FFFF}]+|[^ \t\r\n\f]/gsu;

  const tokens = [...schema.matchAll(pattern)].filter(
    ([token]) => !token.startsWith('--') && !token.startsWith('/*') && token !== '\uFEFF',
  );

  const expressions: Array<Expression> = [];
  let depth = 0;
  let start = 0;
  let field: z.infer<typeof column> | undefined;

  let references = new Set<string>();

  for (const [index, match] of tokens.entries()) {
    const [token] = match;
    const previous = tokens[index - 1]?.[0];
    const next = tokens[index + 1]?.[0];

    if (depth === 0) {
      if (token === '(' && previous !== undefined && /^(?:check|as)$/iu.test(previous)) {
        depth = 1;
        start = match.index + 1;
        field = /^as$/iu.test(previous) ? computedFields.shift() : undefined;

        references = new Set();
      }
    } else if (token === '(') {
      depth++;
    } else if (token === ')') {
      depth--;

      if (depth === 0) {
        expressions.push({ start, end: match.index, generated: field, references });
      }
    } else if (next !== '(' && next !== '.' && (!token.startsWith("'") || previous === '.')) {
      const quote = token.charAt(0);

      const identifier = ["'", '"', '`', '['].includes(quote)
        ? token.slice(1, -1).replaceAll(quote.repeat(2), quote)
        : token;

      const name = normalizeIdentifier(identifier);

      if (previous?.toUpperCase() !== 'AS' && names.has(name)) {
        references.add(name);
      }
    }
  }

  return expressions;
}

function normalizeIdentifier(name: string) {
  // SQLite folds only ASCII letters in identifiers.
  return name.replaceAll(/[A-Z]/gu, (letter) => letter.toLowerCase());
}

function probeChecks(schema: string, name: string, columns: ReadonlyArray<z.infer<typeof column>>) {
  const required = columns.filter(
    (field) =>
      field.hidden === 0 && field.rowid === 0 && (field.literal !== null || field.required === 1),
  );

  const placeholders = { INTEGER: '1', INT: '1', REAL: '1', TEXT: "'{}'", BLOB: "X'00'", ANY: '1' };

  const values =
    required.length === 0
      ? 'DEFAULT VALUES'
      : `(${required.map((field) => `"${field.name.replaceAll('"', '""')}"`).join(',')}) VALUES (${required.map((field) => placeholders[field.type]).join(',')})`;

  // Try the table's checks without firing its triggers or touching migrated data.
  const probe = openBunEngine(':memory:');

  try {
    probe.all(schema, []);

    return probeInsert(
      probe,
      `INSERT INTO "${name.replaceAll('"', '""')}" ${values} RETURNING 1 AS usable`,
    );
  } finally {
    probe.close();
  }
}
