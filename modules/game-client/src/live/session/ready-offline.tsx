import { Text } from '@vers/design-system';
import { useContent } from '../../device/reads/use-content';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { useSavedCopy } from '../../device/reads/use-saved-copy';

// whether the game opens and plays on this device with no connection
export function ReadyOffline() {
  const isGameSaved = useSavedCopy().isSaved;
  const avatar = useSavedAvatar().data;
  const content = useContent().data;

  // this device has said nothing yet of a chosen avatar
  if (avatar === undefined && content === undefined && isGameSaved) {
    return <Text>Choose an avatar to play it with no connection.</Text>;
  }

  const missing = [
    ...(isGameSaved ? [] : ['the game']),
    ...(avatar ? [] : ['your avatar']),
    ...(content ? [] : ['the rules of its fights']),
  ];

  if (content && missing.length === 0) {
    return (
      <>
        <Text>Ready offline.</Text>
        <Text>Content {content.contentVersion}</Text>
      </>
    );
  }

  const list = new Intl.ListFormat('en', { type: 'conjunction' }).format(missing);

  return <Text>Not ready offline yet. Still to save: {list}.</Text>;
}
