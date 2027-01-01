import type { Migration } from '@vers/sqlite';
import { wipePlay } from './wipe-play';

// the slots of the formats before this one, in the order that their rules added lines
const titles = [
  { id: 'weapon', title: 'Weapon' },
  { id: 'body-armour', title: 'Body armour' },
];

export const wipeForSlots: Migration = {
  number: 12,
  name: 'wipe-7',
  up(all) {
    wipePlay(all);
    all('DELETE FROM play_rights', []);
    all('UPDATE play_avatars SET settled_open_entry_id = NULL', []);

    const [newest] = all(
      `SELECT v.number, c.document FROM play_rules_versions v
        JOIN play_contents c ON c.version = v.content_version ORDER BY v.number DESC LIMIT 1`,
      [],
    );

    if (!newest) {
      return;
    }

    const document: unknown = JSON.parse(String(newest['document']));

    if (!hasOldGear(document)) {
      return;
    }

    const { slots, startingWeapon, ...rest } = document.gear;

    // content with no armour names no slot for it, and a slot has to take something
    const named = titles.filter((slot) => slots.some((rule) => rule.slot === slot.id));

    const gear = {
      ...rest,
      slots: named.map((slot) => ({
        id: slot.id,
        title: slot.title,
        takes: slots.filter((rule) => rule.slot === slot.id).map((rule) => rule.class),
        emptyLines: slot.id === 'weapon' ? startingWeapon : [],
      })),
    };

    const [last] = all('SELECT MAX(CAST(version AS INTEGER)) AS version FROM play_contents', []);
    const contentVersion = String(Number(last?.['version']) + 1);

    all('INSERT INTO play_contents VALUES (?, ?)', [
      contentVersion,
      JSON.stringify({ ...document, gear, contentVersion }),
    ]);

    // the next version is made from the newest one's content
    all('UPDATE play_rules_versions SET content_version = ? WHERE number = ?', [
      contentVersion,
      newest['number'] ?? null,
    ]);
  },
};

interface OldSlot {
  readonly class: string;
  readonly slot: string;
}

function hasOldGear(document: unknown): document is {
  readonly gear: { readonly slots: ReadonlyArray<OldSlot>; readonly startingWeapon: unknown };
} {
  return (
    typeof document === 'object' &&
    document !== null &&
    'gear' in document &&
    typeof document.gear === 'object' &&
    document.gear !== null &&
    'startingWeapon' in document.gear &&
    'slots' in document.gear &&
    Array.isArray(document.gear.slots)
  );
}
