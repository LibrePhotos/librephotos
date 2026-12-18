export type Draft = Readonly<{ dirty: () => boolean; settle: () => void }>;

export type Drafts = Readonly<{
  register: (draft: Draft) => () => void;
  dirty: () => boolean;
  settle: () => void;
}>;

export function createDrafts(): Drafts {
  const open = new Set<Draft>();
  return {
    register: draft => {
      open.add(draft);
      return () => {
        open.delete(draft);
      };
    },
    dirty: () => [...open].some(draft => draft.dirty()),
    settle: () => {
      const settling = [...open];
      open.clear();
      settling.forEach(draft => draft.settle());
    },
  };
}
