# Restore a server's file

Bring back `game.db`, `features.db` or `accounts.db` after a disk is lost or a bad write spoils the
file. Each service's machine runs [Litestream](https://litestream.io) beside the service. Litestream
sends each change to the service's own Cloudflare R2 bucket within about two seconds, and keeps 30
days.

Every restore ends
[what a player may have withdrawn since the copy](../design/avatar-chain/sqlite.md#constraints). For
`accounts.db`, that signs every player out.

## The disk is lost

A machine that starts with no file fetches the newest copy by itself. Give the service a new machine
with an empty volume:

1. Note the old machine's volume ID, from `fly volumes list --app <app>`.
2. Stop the old machine, so that two machines never send copies to one bucket. Never use
   `fly machine kill`, because Fly starts a killed machine again:
   `fly machine stop <machine_id> --app <app>`. Go on when
   `fly machine status <machine_id> --app <app>` shows `stopped`.
3. Clone it: `fly machine clone <machine_id> --app <app>`. The clone runs the same image on an empty
   volume. Expect a log line with `"kind":"restored"`, the time of the copy in `copiedAtMs` and how
   much was lost in `lostMs`. On `"kind":"no-copy"`, the bucket's folder was empty and the service
   has started a new file. Keep the old machine and its volume, and check `COPIES_URL`.
4. When the log shows `"kind":"restored"` and the health check passes, remove the old machine:
   `fly machine destroy <machine_id> --app <app> --force`.
5. Remove the volume you noted, because Fly keeps it and bills for it. This deletes its data for
   good: `fly volumes destroy <volume_id> --app <app>`.
6. When the file is `game.db`, [restore `features.db` too](#a-bad-write-spoiled-the-file).

When the machine can't read the bucket, it refuses to start, so that an empty file never takes the
place of the real one. Fix the address or the key that the log names, and it starts by itself.

## A bad write spoiled the file

Go back to a moment before the write. Everything after that moment is lost to the players, so choose
the latest one that is still good. After about five minutes, Litestream merges the changes of each
30 seconds. A restore to an older time can then miss up to the last 30 seconds before it. The time
of the last change it kept is in `copiedAtMs`.

1. Run the restore on the service's machine, with a time in UTC:

   ```bash
   fly ssh console --app <app> -C "server-file restore --at 2026-12-30T20:15:00Z"
   ```

   Expect one line of JSON with `"kind":"restored"`. The command checks the copy before it stops the
   service. On `"kind":"failed"`, nothing has changed, and `why` has the reason.

2. Watch the service stop and start on the restored file: `fly logs --app <app>`. The game stays
   down until `startsAtMs`, 11 minutes later, so that no yes a player gave before the restore still
   works.

When you restore `game.db`, restore `features.db` too, with a time no later than the game's
`copiedAtMs`. Otherwise a quest can stay marked as paid when the game no longer has the gold.

To undo a restore, run it again with a time just before the first one. The file that you replaced is
still in the bucket.

## Copying has stopped

The service keeps running and saving while its copies fail, and Litestream catches up by itself once
the bucket answers. Until then, a lost disk loses everything since the last copy. Read the time
since the last copy, in milliseconds, in the metric `vers.files.copy_age`. It normally stays under a
few seconds, even when nobody plays.

Look for `level=ERROR` in `fly logs --app <app>`. An `api error` there means a wrong key or bucket.

## Give a service its copies

1. Build the image with `--target with-file` from
   [the services' Dockerfile](../../services/Dockerfile). Add a `src/server-file.ts` to the service
   that names its file's tables, as [the game's](../../services/game/src/server-file.ts) does.
2. In its `fly.toml`, mount a volume, and set:

   | Setting        | Value                                                                                                     |
   | -------------- | --------------------------------------------------------------------------------------------------------- |
   | `FILE`         | The file's path on the volume, such as `/data/game.db`                                                    |
   | `COPIES_URL`   | `s3://<bucket>/<file_name>?endpoint=https://<cloudflare_account_id>.r2.cloudflarestorage.com&region=auto` |
   | `kill_timeout` | 20 seconds. The service has 10 to stop, and Litestream then has 5 to send the last changes                |

3. For a service other than accounts, game or features, create a private R2 bucket. Then create a
   token that can read and write objects in that bucket only. A shared bucket would let one service
   read another's file. Those three services have theirs, named `vers-<service>-copies`.
4. Set the app's secrets `LITESTREAM_ACCESS_KEY_ID` and `LITESTREAM_SECRET_ACCESS_KEY` to the
   bucket's key pair. For those three services, the pair and the bucket's endpoint are in the
   1Password item `r2-vers-<service>-copies`, in the `vers` vault.
