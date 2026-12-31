import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { setPublished, useWorkshopStore } from '../state';

// Publishes the open numbers. The draft's file then names the version that it became, so the next
// publish of that draft starts from there.
export function usePublish() {
  const client = useQueryClient();
  const save = useMutation(api.draft.save.mutationOptions());

  const publish = useMutation(
    api.content.publish.mutationOptions({
      onMutate: () => ({ draftName: useWorkshopStore.getState().draftName }),
      onSuccess: (published, input, started) => {
        const name = started.draftName;

        setPublished(name, input.content, published.version);

        if (name !== null) {
          save.mutate({ name, content: { ...input.content, contentVersion: published.version } });
        }
      },

      // a refusal can mean that another version is live now
      onSettled: () => client.invalidateQueries({ queryKey: api.content.pull.key() }),
    }),
  );

  return { publish, error: publish.error ?? save.error };
}
