import type { ReactNode } from 'react';
import { ScreenLayout } from '../layout/screen-layout';

export function Engagement(props: Readonly<{ children: ReactNode }>) {
  return <ScreenLayout title="Engagement">{props.children}</ScreenLayout>;
}
