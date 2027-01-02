import { FFIType, dlopen } from 'bun:ffi';
import { chromium } from '@playwright/test';
import invariant from 'tiny-invariant';
import { WEB_VIEW_PORT } from './constants';

// Stops the program that runs the open window's web view on Windows, as a hang of it does. It answers
// nothing until it is ended, which the caller does with the returned function.
export async function freezeWebView(): Promise<() => void> {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${WEB_VIEW_PORT}`);
  const session = await browser.newBrowserCDPSession();
  const programs = await session.send('SystemInfo.getProcessInfo');

  await browser.close();

  const id = programs.processInfo.find((one) => one.type === 'browser')?.id;

  invariant(id !== undefined, 'The web view names no program of its own');
  suspendProgram(id);

  return () => {
    process.kill(id, 'SIGKILL');
  };
}

// the right to stop and resume a program
const SUSPEND_RESUME = 0x0800;

function suspendProgram(id: number) {
  const kernel = dlopen('kernel32.dll', {
    OpenProcess: { args: [FFIType.u32, FFIType.i32, FFIType.u32], returns: FFIType.ptr },
    CloseHandle: { args: [FFIType.ptr], returns: FFIType.i32 },
  });

  const system = dlopen('ntdll.dll', {
    NtSuspendProcess: { args: [FFIType.ptr], returns: FFIType.i32 },
  });

  const handle = kernel.symbols.OpenProcess(SUSPEND_RESUME, 0, id);

  invariant(handle !== null, `Windows opens no program ${id}`);

  const status = system.symbols.NtSuspendProcess(handle);

  kernel.symbols.CloseHandle(handle);
  kernel.close();
  system.close();

  invariant(status === 0, `Windows did not stop program ${id}: ${status}`);
}
