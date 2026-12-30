import type { FileShape } from '@vers/sqlite';

export const notesShape: FileShape = {
  name: 'game.db',
  applicationID: 0x7667007f,
  migrations: [
    {
      number: 1,
      name: 'notes-create',
      up: (all) => {
        all('CREATE TABLE notes_kept(id INTEGER PRIMARY KEY, state TEXT NOT NULL) STRICT', []);
      },
    },
  ],
  onRestore: (all) => {
    all("UPDATE notes_kept SET state = 'ended'", []);
  },
};
