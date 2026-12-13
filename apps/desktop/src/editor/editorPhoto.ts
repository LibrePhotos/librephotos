import type { LocalPhotoEditFile } from "@librephotos/local-db";
import type { Size } from "@librephotos/photo-editor/engine/geometry";
import { createContext, useContext } from "react";

export type EditorPhoto = Readonly<{ stamp: LocalPhotoEditFile; fullSize: Size }>;

export const EditorPhotoContext = createContext<EditorPhoto>({
  stamp: { sizeBytes: -1, modifiedAt: -1 },
  fullSize: { width: 1, height: 1 },
});

export const useEditorPhoto = (): EditorPhoto => useContext(EditorPhotoContext);
