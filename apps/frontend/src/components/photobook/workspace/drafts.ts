export type Draft = Readonly<{ dirty: () => boolean; settle: () => void; discard?: () => boolean }>;

export type Drafts = Readonly<{
  register: (draft: Draft) => () => void;
  dirty: () => boolean;
  settle: () => void;
  discard: () => boolean;
}>;

export function createDrafts(): Drafts {
  const open = new Set<Draft>();
  const take = () => {
    const taken = [...open];
    open.clear();
    return taken;
  };
  const dropOne = (draft: Draft) => {
    if (draft.discard !== undefined) return draft.discard();
    if (draft.dirty()) draft.settle();
    return false;
  };
  return {
    register: draft => {
      open.add(draft);
      return () => {
        open.delete(draft);
      };
    },
    dirty: () => [...open].some(draft => draft.dirty()),
    settle: () => take().forEach(draft => draft.settle()),
    discard: () => take().reduce((took, draft) => dropOne(draft) || took, false),
  };
}
