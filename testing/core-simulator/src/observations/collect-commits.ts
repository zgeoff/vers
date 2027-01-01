import { z } from 'zod';

const figure = z.object({ name: z.string(), subject: z.string(), amount: z.number() });
const worn = z.object({ itemID: z.string(), class: z.string() });

const report = z.object({
  stream: z.literal('play'),
  avatarID: z.string(),
  number: z.int().positive(),
  worn: z.array(worn),
  figures: z.array(figure),
});

const change = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('link'),
    history: z.string(),
    id: z.string(),
    value: z.string().nullable(),
  }),
  z.object({
    kind: z.literal('paid'),
    history: z.string().nullable().optional(),
    avatar: z.string(),
    id: z.string(),
    value: z.int(),
  }),
  z.object({ kind: z.literal('node'), avatar: z.string(), id: z.string(), value: z.string() }),
  z.object({ kind: z.literal('report'), avatar: z.string(), id: z.int(), value: z.string() }),
]);

export function collectCommits() {
  const cleared = new Set<string>();

  const clears: Array<{ avatarID: string; closeID: string; place: number | null }> = [];
  const accepted: Array<{ history: string; linkID: string; live: string | null }> = [];
  const reports: Array<z.infer<typeof report> & { closeID: string | null }> = [];
  const settlements: Array<{ avatarID: string; entryID: string; xp: number }> = [];

  const record = (rows: ReadonlyArray<unknown>) => {
    const changes = rows.map((row) => change.parse(row));
    const paid = changes.filter((row) => row.kind === 'paid');

    const fresh = changes
      .filter((row) => row.kind === 'node')
      .filter(
        (row) =>
          !cleared.has(`${row.avatar}/${row.id}`) &&
          z.object({ isCleared: z.boolean().optional() }).parse(JSON.parse(row.value)).isCleared ===
            true,
      );

    for (const node of fresh) {
      cleared.add(`${node.avatar}/${node.id}`);
    }

    for (const row of changes) {
      if (row.kind === 'link') {
        accepted.push({ linkID: row.id, history: row.history, live: row.value });
      } else if (row.kind === 'paid') {
        settlements.push({ avatarID: row.avatar, entryID: row.id, xp: row.value });

        if (row.history === 'closes') {
          const places = fresh
            .filter((node) => node.avatar === row.avatar)
            .map((node) => Number(node.id.split('_')[0]));

          for (const place of places.length > 0 ? places : [null]) {
            clears.push({ avatarID: row.avatar, closeID: row.id, place });
          }
        }
      } else if (row.kind === 'report') {
        const stored = report.parse(JSON.parse(row.value));
        const matches = paid.filter((payment) => payment.avatar === row.avatar);

        const closeID =
          matches.length === 1 && stored.avatarID === row.avatar && stored.number === row.id
            ? (matches[0]?.id ?? null)
            : null;

        reports.push({ ...stored, closeID });
      }
    }
  };

  return { clears, record, accepted, reports, settlements };
}
