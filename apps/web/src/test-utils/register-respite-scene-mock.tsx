import { mock } from 'bun:test';

export async function registerRespiteSceneMock(): Promise<void> {
  await mock.module('../routes/-game/respite-scene', () => ({
    RespiteScene: () => <p data-testid="respite-scene-stub">RESPITE_SCENE</p>,
  }));
}
