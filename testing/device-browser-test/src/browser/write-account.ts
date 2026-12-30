import { openBrowserPlayStore } from '@vers/device-browser';
import { buildSignIn } from './build-sign-in';

export async function writeAccount(name: string, signInNumber: number) {
  const opened = await openBrowserPlayStore(name, () => {});
  const answer = await opened.store.writeSignIn(buildSignIn(signInNumber));

  return answer.kind;
}
