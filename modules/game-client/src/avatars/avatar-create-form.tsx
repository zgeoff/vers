import { Field, Heading, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useState } from 'react';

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

type Way = 'self-found' | 'trade';

interface NewAvatar {
  readonly name: string;
  readonly way: Way;
}

interface AvatarCreateFormProps {
  readonly errors: Readonly<Partial<Record<'form' | 'name' | 'way', string>>>;
  readonly isPending: boolean;
  readonly onCreate: (avatar: NewAvatar) => void;
}

export function AvatarCreateForm(props: AvatarCreateFormProps) {
  const errors = props.errors;
  const [way, setWay] = useState<Way>('trade');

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
            id: 'name',
            name: 'name',
            placeholder: 'Enter your name',
          }}
          labelProps={{ children: 'Name', htmlFor: 'name' }}
        />
        <div className={modeGroupStyles} role="radiogroup" aria-label="Economy mode">
          <label className={modeOptionStyles}>
            <input
              checked={way === 'trade'}
              name="way"
              onChange={() => {
                setWay('trade');
              }}
              type="radio"
              value="trade"
            />
            <span className={modeLabelStyles}>Trade</span>
          </label>
          <label className={modeOptionStyles}>
            <input
              checked={way === 'self-found'}
              name="way"
              onChange={() => {
                setWay('self-found');
              }}
              type="radio"
              value="self-found"
            />
            <span className={modeLabelStyles}>Self-Found</span>
          </label>
          {way === 'self-found' && (
            <Text className={modeWarningStyles} role="alert">
              Self-Found is permanent. Nothing this avatar earns can ever be traded, gifted, or
              moved to another avatar. A player who never trades loses nothing by staying Trade.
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
    </main>
  );
}
