import { Button, Text } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { ItemEntry } from '../../items';
import { formatAmount } from '../items/format-amount';
import { useChoice } from './use-choice';

interface SkillsProps {
  readonly avatar: ShownAvatar;
  readonly skills: NonNullable<DeviceOutputs['readContent']>['skills'];
}

export function Skills(props: Readonly<SkillsProps>) {
  const choice = useChoice();
  const chosenID = props.avatar.gear.skillID;

  // an avatar that never chose, or whose skill the content dropped, fights with the first
  const chosen = props.skills.find((skill) => skill.skillID === chosenID) ?? props.skills.at(0);

  return (
    <>
      {props.skills.map((skill) => (
        <ItemEntry
          item={{
            name: skill.title,
            lines: [
              { id: 'damage', text: `${formatAmount(skill.damageMilli, 'points')} damage` },
              { id: 'time', text: `${skill.attackMs / 1000} s attack time` },
            ],
          }}
          key={skill.skillID}
          mark={skill === chosen ? 'Chosen' : null}
        >
          {skill !== chosen && (
            <Button
              aria-label={`Choose ${skill.title}`}
              disabled={choice.isPending}
              onClick={() => {
                choice.submitChange({
                  call: (device) =>
                    device.writeChoice({
                      avatarID: props.avatar.identity.avatarID,
                      kind: 'choose-skill',
                      body: { skillID: skill.skillID },
                    }),
                });
              }}
              size="sm"
              type="button"
            >
              Choose
            </Button>
          )}
        </ItemEntry>
      ))}
      {choice.failure !== null && <Text role="alert">{choice.failure}</Text>}
    </>
  );
}
