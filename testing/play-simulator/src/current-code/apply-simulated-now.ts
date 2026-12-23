import postgres from 'postgres';
import { z } from 'zod';

const ClockedColumnsSchema = z.array(z.object({ column: z.string(), table: z.string() }));

// Postgres looks up an unqualified `now()` through the search path, so a session that lists
// `pg_catalog` last calls this function in place of the built-in one. A column default is bound when
// its table is created, so each default is written again.
export async function applySimulatedNow(databaseURL: string): Promise<void> {
  const connection = postgres(databaseURL, { max: 1, onnotice: () => {} });

  try {
    await connection.unsafe(`
      create table public.simulated_clock (at timestamptz not null);
      insert into public.simulated_clock values (pg_catalog.now());
      create sequence public.simulated_tick;
      create function public.now() returns timestamptz language plpgsql stable as $$
        declare
          tick text := nullif(current_setting('simulated.tick', true), '');
        begin
          if tick is null then
            tick := nextval('public.simulated_tick')::text;
            perform set_config('simulated.tick', tick, true);
          end if;
          return (select at from public.simulated_clock) + tick::bigint * interval '1 microsecond';
        end;
      $$;
    `);

    const rows = await connection`
        select table_name as "table", column_name as "column"
        from information_schema.columns
        where table_schema = 'public' and column_default like '%now()%'
      `;

    const columns = ClockedColumnsSchema.parse(rows);

    const statements = columns.map(
      (entry) =>
        `alter table public."${entry.table}" alter column "${entry.column}" set default public.now()`,
    );

    await connection.unsafe(statements.join(';\n'));
  } finally {
    await connection.end();
  }
}
