import type { Kysely } from 'kysely';
import { sql } from 'kysely';

// a new account exists only in the accounts service's own file, so an avatar names a user that this
// database never holds
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('active_avatars')
    .dropConstraint('active_avatars_user_id_users_id_fk')
    .execute();

  await db.schema.alterTable('avatars').dropConstraint('avatars_user_id_users_id_fk').execute();
}

// NOT VALID skips the rows already here, whose user can be missing, and checks later writes
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE avatars ADD CONSTRAINT avatars_user_id_users_id_fk
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE NOT VALID
  `.execute(db);

  await sql`
    ALTER TABLE active_avatars ADD CONSTRAINT active_avatars_user_id_users_id_fk
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE NOT VALID
  `.execute(db);
}
