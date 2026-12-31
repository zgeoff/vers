import type { Content } from '@vers/workshop-contract';
import { useWorkshopStore } from './use-workshop-store';

export function setOpenDraft(draftName: string | null, content: Content) {
  useWorkshopStore.setState({
    draftName,
    content,
    savedContent: content,
    range: null,
    watchedFight: null,
    isPublishing: false,
  });
}
