import type { ComponentType } from 'react';

// what a feature's folder gives the game: its button in the menu, and its page
export interface FeatureScreen {
  readonly title: string;
  readonly Icon: ComponentType<{ readonly className?: string }>;
  readonly Page: ComponentType;
}
