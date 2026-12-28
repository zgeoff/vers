// Repository paths supplied by hooks override cwd. Keep transport and configuration policy.
export function readRemovalOptions(cwd: string) {
  const env = { ...process.env };

  for (const key of [
    'GIT_DIR',
    'GIT_WORK_TREE',
    'GIT_IMPLICIT_WORK_TREE',
    'GIT_COMMON_DIR',
    'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    'GIT_PREFIX',
    'GIT_SHALLOW_FILE',
    'GIT_GRAFT_FILE',
    'GIT_REPLACE_REF_BASE',
    'GIT_QUARANTINE_PATH',
  ]) {
    delete env[key];
  }

  return { cwd, env };
}
