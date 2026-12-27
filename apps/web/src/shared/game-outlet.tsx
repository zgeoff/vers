import { Outlet } from '@tanstack/react-router';
import type { ComponentType, ReactNode } from 'react';

export function GameOutlet(props: Readonly<{ sheet?: ComponentType<{ children: ReactNode }> }>) {
  const Sheet = props.sheet;

  return Sheet ? (
    <Sheet>
      <Outlet />
    </Sheet>
  ) : (
    <Outlet />
  );
}
