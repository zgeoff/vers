import { mock } from 'bun:test';

export async function registerGameCanvasMock(): Promise<void> {
  await mock.module('../routes/-game/game-world', () => ({
    GameWorld: () => <p data-testid="game-canvas-stub">GAME_CANVAS</p>,
  }));
}
