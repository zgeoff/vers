import { screen as avatars } from '../features/avatars';
import { screen as shop } from '../features/shop';

export { ScreenProvider } from './use-feature';
export const screens = { avatars, shop } as const;
