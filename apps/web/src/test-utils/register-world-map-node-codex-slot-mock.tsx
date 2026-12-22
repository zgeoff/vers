import { mock } from 'bun:test';

export async function registerWorldMapNodeCodexSlotMock(): Promise<void> {
  await mock.module('../components/world-map-node-codex-slot', () => ({
    WorldMapNodeCodexSlot: () => <p data-testid="world-map-node-codex-stub">CODEX</p>,
  }));
}
