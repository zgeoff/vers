import type { Migration } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { buildUpgradedContent } from './build-upgraded-content';
import { wipePlay } from './wipe-play';

export const wipeForGear: Migration = {
  number: 10,
  name: 'wipe-5',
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

    invariant(typeof document === 'object' && document, 'Invalid published content');

    const [last] = all('SELECT MAX(CAST(version AS INTEGER)) AS version FROM play_contents', []);
    const contentVersion = String(Number(last?.['version']) + 1);

    all('INSERT INTO play_contents VALUES (?, ?)', [
      contentVersion,
      JSON.stringify({ ...buildUpgradedContent(document), contentVersion }),
    ]);

    // the next version is made from the newest one's content
    all('UPDATE play_rules_versions SET content_version = ? WHERE number = ?', [
      contentVersion,
      newest['number'] ?? null,
    ]);
  },
};
