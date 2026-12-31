import { mock } from 'bun:test';

export async function registerAvatarViewerMock(): Promise<void> {
  await mock.module('@vers/game-client/avatar', () => ({
    AvatarViewer: () => <p data-testid="avatar-viewer-stub">AVATAR_VIEWER</p>,
  }));
}
