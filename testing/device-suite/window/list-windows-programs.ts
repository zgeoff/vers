import { FFIType, dlopen } from 'bun:ffi';
import invariant from 'tiny-invariant';

interface Program {
  readonly id: number;
  readonly path: string;
}

const MOST_PROGRAMS = 4096;
const LONGEST_PATH = 32_768;

// the right to ask for a program's path, which the system gives for most programs
const QUERY_LIMITED_INFORMATION = 0x1000;

// Every running program whose path the system tells. A PowerShell that lists them takes seconds to
// start while Windows installs its own updates.
export function listWindowsPrograms(): ReadonlyArray<Program> {
  const kernel = dlopen('kernel32.dll', {
    K32EnumProcesses: {
      args: [FFIType.ptr, FFIType.u32, FFIType.ptr],
      returns: FFIType.i32,
    },
    OpenProcess: { args: [FFIType.u32, FFIType.i32, FFIType.u32], returns: FFIType.ptr },
    QueryFullProcessImageNameW: {
      args: [FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.ptr],
      returns: FFIType.i32,
    },
    CloseHandle: { args: [FFIType.ptr], returns: FFIType.i32 },
  });

  const ids = new Uint32Array(MOST_PROGRAMS);
  const usedBytes = new Uint32Array(1);

  const isListed = kernel.symbols.K32EnumProcesses(ids, ids.byteLength, usedBytes);

  invariant(isListed !== 0, 'Windows lists no programs');

  const count = (usedBytes[0] ?? 0) / Uint32Array.BYTES_PER_ELEMENT;

  const programs = [...ids.subarray(0, count)].flatMap((id) => {
    const handle = kernel.symbols.OpenProcess(QUERY_LIMITED_INFORMATION, 0, id);

    if (handle === null) {
      return [];
    }

    const path = new Uint16Array(LONGEST_PATH);
    const length = new Uint32Array([path.length]);

    const isNamed = kernel.symbols.QueryFullProcessImageNameW(handle, 0, path, length);

    kernel.symbols.CloseHandle(handle);

    return isNamed === 0
      ? []
      : [{ id, path: new TextDecoder('utf-16le').decode(path.subarray(0, length[0])) }];
  });

  kernel.close();

  return programs;
}
