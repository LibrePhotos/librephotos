import { lazy, Suspense, type ComponentProps } from "react";

const Editor = lazy(() => import("./PhotoEditor").then(m => ({ default: m.PhotoEditor })));

export function LazyPhotoEditor(props: ComponentProps<typeof Editor>) {
  return (
    <Suspense fallback={null}>
      <Editor {...props} />
    </Suspense>
  );
}
