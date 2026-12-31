import { useWorkshopStore } from './use-workshop-store';

export function setIsPublishing(isPublishing: boolean) {
  useWorkshopStore.setState({ isPublishing });
}
