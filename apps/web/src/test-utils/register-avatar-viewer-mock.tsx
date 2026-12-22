import { mock } from 'bun:test';

export async function registerAvatarViewerMock(): Promise<void> {
  await mock.module('../routes/-avatar/avatar-viewer', () => ({
    AvatarViewer: () => <p data-testid="avatar-viewer-stub">AVATAR_VIEWER</p>,
  }));
}
