import { Field, Heading, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { Fragment, useState } from 'react';
import type { NewAvatar, WayToPlay } from '../device/types';
import { WAY_TITLES } from './constants';

const screenStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '6',
  padding: '8',
});

const formStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  maxWidth: '96',
  width: 'full',
});

const modeGroupStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  marginBottom: '3',
});

const modeOptionStyles = css({
  alignItems: 'center',
  display: 'flex',
  flexFlow: 'row nowrap',
  gap: '3',
});

const modeLabelStyles = css({
  color: 'text.primary',
  fontSize: 'md',
});

const modeWarningStyles = css({
  borderColor: 'border.danger',
  borderWidth: '[1px]',
  color: 'text.danger',
  fontSize: 'sm',
  padding: '3',
});

const modeReasonStyles = css({ color: 'text.muted', fontSize: 'sm' });

interface AvatarCreateFormProps {
  readonly errors: Readonly<Partial<Record<'form' | 'name' | 'way', string>>>;
  readonly isPending: boolean;

  // the ways that the form offers, with the one that is chosen at first
  readonly ways?: ReadonlyArray<WayToPlay>;

  // why a way that the form offers can't be chosen now
  readonly unavailable?: Readonly<Partial<Record<WayToPlay, string>>>;
  readonly initial?: NewAvatar | null;
  readonly onCreate: (avatar: NewAvatar) => void;

  // what the page shows below the form
  readonly children?: ReactNode;
}

const SERVER_WAYS: ReadonlyArray<WayToPlay> = ['trade', 'self-found'];

export function AvatarCreateForm(props: AvatarCreateFormProps) {
  const errors = props.errors;
  const ways = props.ways ?? SERVER_WAYS;
  const unavailable = props.unavailable ?? {};
  const [chosen, setChosen] = useState<WayToPlay | null>(props.initial?.way ?? null);
  const way = chosen ?? ways.find((offered) => unavailable[offered] === undefined) ?? 'trade';

  return (
    <main className={screenStyles}>
      <Heading level={1}>Create an Avatar</Heading>
      <form
        className={formStyles}
        onSubmit={(event) => {
          event.preventDefault();

          const name = new FormData(event.currentTarget).get('name');

          props.onCreate({ name: typeof name === 'string' ? name : '', way });
        }}
      >
        <Field
          errors={errors.name === undefined ? [] : [errors.name]}
          inputProps={{
            autoComplete: 'off',
            autoFocus: true,
            defaultValue: props.initial?.name ?? '',
            id: 'name',
            name: 'name',
            placeholder: 'Enter your name',
          }}
          labelProps={{ children: 'Name', htmlFor: 'name' }}
        />
        <div className={modeGroupStyles} role="radiogroup" aria-label="Economy mode">
          {ways.map((offered) => (
            <Fragment key={offered}>
              <label className={modeOptionStyles}>
                <input
                  checked={way === offered}
                  disabled={unavailable[offered] !== undefined}
                  name="way"
                  onChange={() => {
                    setChosen(offered);
                  }}
                  type="radio"
                  value={offered}
                />
                <span className={modeLabelStyles}>{WAY_TITLES[offered]}</span>
              </label>
              {unavailable[offered] !== undefined && (
                <Text className={modeReasonStyles}>{unavailable[offered]}</Text>
              )}
            </Fragment>
          ))}
          {way === 'self-found' && (
            <Text className={modeWarningStyles} role="alert">
              Self-Found is permanent. Nothing this avatar earns can ever be traded, gifted, or
              moved to another avatar. A player who never trades loses nothing by staying Trade.
            </Text>
          )}
          {way === 'offline' && (
            <Text className={modeWarningStyles} role="alert">
              Completely Offline is permanent. This avatar needs no account and no connection, and
              it lives on this device alone. It can never trade or come online, and it is gone if
              the game’s data here is deleted.
            </Text>
          )}
          {errors.way !== undefined && (
            <Text className={modeWarningStyles} role="alert">
              {errors.way}
            </Text>
          )}
        </div>
        {errors.form !== undefined && <Text role="alert">{errors.form}</Text>}
        <StatusButton
          disabled={props.isPending}
          status={props.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
          type="submit"
          variant="primary"
          fullWidth
        >
          Create Avatar
        </StatusButton>
      </form>
      {props.children}
    </main>
  );
}
