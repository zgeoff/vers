const IMAGE_REGISTRY = 'ghcr.io/zgeoff';

// the ref the images job pushes: one package per app, tagged with the commit
export function buildImageRef(app: string, sha: string): string {
  return `${IMAGE_REGISTRY}/${app}:${sha}`;
}
