import { useRemoveFromTagMutation } from "../../api_client/tags/hooks";
import { pickedPhotos, selectAllOf, selectedCount } from "../photolist/photoListSelection";
import type { PhotoRef, Selected } from "../photolist/photoListSelection";

export type RemoveFromTagOptions = Readonly<{
  tagId: number | string | undefined;
  name: string;
  selected: Selected<PhotoRef>;
  onDone: () => void;
}>;

export function useRemoveFromTag({ tagId, name, selected, onDone }: RemoveFromTagOptions): () => void {
  const remove = useRemoveFromTagMutation();
  return () => {
    remove.mutate({
      id: Number(tagId),
      name,
      photos: pickedPhotos(selected).map(photo => photo.id),
      selectAll: selectAllOf(selected),
      count: selectedCount(selected),
    });
    onDone();
  };
}
