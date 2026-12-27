import { openFile } from '@vers/sqlite';
import type { FileShape } from '@vers/sqlite';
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

// Keep Kysely in libs/sqlite. These private declarations match its ColumnType for writes.
const generated = `type Generated<T> = {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
};`;

const computed = `type GeneratedAlways<T> = {
  readonly __select__: T;
  readonly __insert__: never;
  readonly __update__: never;
};`;

const column = z.object({
  name: z.string(),
  type: z.enum(['INTEGER', 'INT', 'REAL', 'TEXT', 'BLOB', 'ANY']),
  required: z.number(),
  rowid: z.number(),
  defaulted: z.number(),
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
         coalesce(upper(trim(dflt_value, ' ()')), 'NULL') != 'NULL' AS defaulted,
         (pk=1 AND type='INTEGER' AND NOT EXISTS
           (SELECT 1 FROM pragma_index_list(?) WHERE origin='pk')) AS rowid
         FROM pragma_table_xinfo(?) ORDER BY cid`,
        [name, name],
      );

      const fields = z
        .array(column)
        .parse(columns)
        .map((field) => {
          const nullable = field.required === 1 || field.rowid === 1 ? '' : ' | null';
          const value = `${types[field.type]}${nullable}`;
          const key = JSON.stringify(field.name);

          if (field.hidden === 2 || field.hidden === 3) {
            group.helpers.add(computed);

            return `${key}: GeneratedAlways<${value}>;`;
          }

          if (field.rowid === 1 || field.defaulted === 1) {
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
