import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { setOpenDraft, setSavedDraft, useWorkshopStore } from '../state';

// The saved drafts, and what the draft bar does with them.
export function useDrafts() {
  const client = useQueryClient();
  const list = useQuery(api.draft.list.queryOptions());
  const refresh = () => client.invalidateQueries({ queryKey: api.draft.key() });

  const open = useMutation(
    api.draft.read.mutationOptions({
      onSuccess: (content, input) => {
        setOpenDraft(input.name, content);
      },
    }),
  );

  const save = useMutation(
    api.draft.save.mutationOptions({
      onMutate: () => ({ openName: useWorkshopStore.getState().draftName }),
      onSuccess: (_, input, started) => {
        setSavedDraft({ openName: started.openName, name: input.name, content: input.content });

        return refresh();
      },
    }),
  );

  const remove = useMutation(api.draft.remove.mutationOptions({ onSuccess: refresh }));

  return {
    names: (list.data ?? []).map((draft) => draft.name),
    error: list.error ?? open.error ?? save.error ?? remove.error,
    open,
    save,
    remove,
  };
}
