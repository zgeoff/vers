import type { ReactNode } from 'react';
import { ScreenLayout } from './screen-layout';

export function Engagement(props: Readonly<{ children: ReactNode }>) {
  return <ScreenLayout title="Engagement">{props.children}</ScreenLayout>;
}
