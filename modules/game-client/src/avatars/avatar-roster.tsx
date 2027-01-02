import { Button, Heading, Text } from '@vers/design-system';
import { css, cx } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { GameLink } from '../address/game-link';
import type { WayToPlay } from '../device/types';
import { WAY_TITLES } from './constants';

const screen = css({
  alignItems: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: '6',
  padding: '8',
});

const grid = css({
  display: 'grid',
  gap: '4',
  gridTemplateColumns: '[repeat(auto-fill,minmax(12rem,1fr))]',
  width: 'full',
});

const slot = css({ display: 'flex', flexDirection: 'column', gap: '2' });
const slotActions = css({ display: 'flex', gap: '2' });

const card = css({
  alignItems: 'flex-start',
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: 'lg',
  borderWidth: '[1px]',
  color: 'text.primary',
  cursor: '[pointer]',
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  minHeight: 'tileMin',
  padding: '5',
  textAlign: 'left',
  transitionDuration: 'fast',
  transitionProperty: '[border-color]',
  _hover: { borderColor: 'border.strong' },
});

const activeCard = css({ borderColor: 'border.strong' });

const createSlot = css({
  alignItems: 'center',
  borderColor: 'border.strong',
  borderRadius: 'lg',
  borderStyle: '[dashed]',
  borderWidth: '[1px]',
  color: 'text.muted',
  cursor: '[pointer]',
  display: 'flex',
  justifyContent: 'center',
  minHeight: 'tileMin',
  padding: '5',
  transitionDuration: 'fast',
  transitionProperty: '[color, border-color]',
  _hover: { borderColor: 'border.strong', color: 'text.primary' },
});

const cardName = css({ fontSize: 'lg', fontWeight: 'semibold' });
const cardMeta = css({ color: 'text.muted', fontSize: 'sm' });
const cardActiveMark = css({ color: 'text.primary', fontSize: 'sm' });

const rejection = css({
  borderColor: 'border.danger',
  borderWidth: '[1px]',
  color: 'text.danger',
  fontSize: 'sm',
  padding: '3',
});

interface AvatarRosterProps {
  readonly activeAvatarID: null | string;
  readonly avatars: ReadonlyArray<{
    readonly id: string;
    readonly name: string;

    // null until this device can work it out
    readonly level: number | null;
    readonly way: WayToPlay;

    // it has to be chosen first before it can change
    readonly isElsewhere?: boolean;
  }>;
  readonly isAtCap: boolean;
  readonly isPending: boolean;
  readonly message: null | string;
  readonly news?: null | string;

  // a roster with no change to offer shows no buttons for one
  readonly changes?: {
    readonly onDelete: (avatarID: string) => void;
    readonly onRename: (avatarID: string) => void;
  };
  readonly onSelect: (avatarID: string) => void;

  // what the list leads to beside an avatar
  readonly children?: ReactNode;
}

export function AvatarRoster(props: AvatarRosterProps) {
  const changes = props.changes;

  return (
    <main className={screen}>
      <Heading level={1}>Choose your avatar</Heading>
      {props.message !== null && (
        <Text className={rejection} role="alert">
          {props.message}
        </Text>
      )}
      {props.message === null && typeof props.news === 'string' && <output>{props.news}</output>}
      <div className={grid}>
        {props.avatars.map((avatar) => {
          const isActive = avatar.id === props.activeAvatarID;

          return (
            <section key={avatar.id} aria-label={avatar.name} className={slot}>
              <button
                className={cx(card, isActive && activeCard)}
                disabled={props.isPending}
                type="button"
                onClick={() => {
                  props.onSelect(avatar.id);
                }}
              >
                <span className={cardName}>{avatar.name}</span>
                <span className={cardMeta}>
                  Level {avatar.level ?? '?'} · {WAY_TITLES[avatar.way]}
                </span>
                {isActive && <span className={cardActiveMark}>Active</span>}
              </button>
              {changes && avatar.isElsewhere !== true && (
                <div className={slotActions}>
                  <Button
                    size="sm"
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      changes.onRename(avatar.id);
                    }}
                  >
                    Rename
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      changes.onDelete(avatar.id);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              )}
            </section>
          );
        })}
        {!props.isAtCap && (
          <GameLink className={createSlot} to="/avatars/create">
            <Text>+ Create avatar</Text>
          </GameLink>
        )}
      </div>
      {props.children}
    </main>
  );
}
