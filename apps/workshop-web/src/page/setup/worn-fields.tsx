import { css } from '@vers/styled-system/css';
import type { ShowAnswer } from '@vers/workshop-contract';
import { Labelled } from '../common/labelled';
import { Note } from '../common/note';
import { Select } from '../common/select';
import { setSetup } from '../state';
import type { Worn } from '../state';

const row = css({ alignItems: 'start', display: 'flex', flexWrap: 'wrap', gap: '4' });
const affixLabel = css({ alignItems: 'center', display: 'flex', fontSize: 'sm', gap: '2' });
const NOTHING = '';

interface Props {
  readonly slots: ShowAnswer['slots'];
  readonly worn: Worn;
}

// The items that the avatar wears. Their lines come from the numbers, so a changed item changes the
// fight.
export function WornFields(props: Props) {
  const worn = props.worn;
  const hasAffixes = Object.values(worn).some((item) => item.affixes.length > 0);

  return (
    <div>
      <div className={row}>
        {props.slots.map((slot) => {
          const picked = worn[slot.id];
          const affixes = picked?.affixes ?? [];
          const item = slot.items.find((candidate) => candidate.name === picked?.base);

          return (
            <div key={slot.id}>
              <Labelled label={slot.title}>
                <Select
                  label={slot.title}
                  onChange={(base) => {
                    const { [slot.id]: _, ...others } = worn;

                    setSetup({
                      worn: base === NOTHING ? others : { ...others, [slot.id]: { base, affixes } },
                    });
                  }}
                  options={[
                    { value: NOTHING, label: 'Nothing' },
                    ...slot.items.map((entry) => ({ value: entry.name, label: entry.title })),
                  ]}
                  value={item?.name ?? NOTHING}
                />
              </Labelled>
              {item?.affixes.map((affix) => {
                const isOn = affixes.includes(affix.name);

                return (
                  <label key={affix.name} className={affixLabel}>
                    <input
                      aria-label={`${slot.title}: ${affix.title}`}
                      checked={isOn}
                      disabled={!isOn && affixes.length >= item.mostAffixes}
                      onChange={() => {
                        const next = isOn
                          ? affixes.filter((name) => name !== affix.name)
                          : [...affixes, affix.name];

                        setSetup({
                          worn: { ...worn, [slot.id]: { base: item.name, affixes: next } },
                        });
                      }}
                      type="checkbox"
                    />
                    {affix.title}
                  </label>
                );
              })}
            </div>
          );
        })}
      </div>
      {hasAffixes && <Note>Each affix counts at the middle of its range.</Note>}
    </div>
  );
}
