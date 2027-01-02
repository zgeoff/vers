import { $ } from 'bun';

// True while the session's bus still gives the app's name to a copy of it.
export async function probeAppName(): Promise<boolean> {
  if (process.platform !== 'linux') {
    return false;
  }

  const answer =
    await $`dbus-send --session --print-reply --dest=org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus.NameHasOwner string:com.versidle.desktop.SingleInstance`.text();

  return answer.includes('boolean true');
}
