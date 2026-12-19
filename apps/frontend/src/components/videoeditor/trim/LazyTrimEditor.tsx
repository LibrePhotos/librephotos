import { Center, Modal } from "@mantine/core";
import React, { Suspense } from "react";
import { FeatureBoundary, FeatureFallback } from "../../common/FeatureBoundary";
import { lazyWithPreload } from "../../common/lazyWithPreload";
import { PageLoader } from "../../common/PageLoader";
import type { TrimEditorProps } from "./TrimEditor";

export const trimEditor = lazyWithPreload<TrimEditorProps>(async () => (await import("./TrimEditor")).TrimEditor);

export function LazyTrimEditor(props: TrimEditorProps) {
  const { onClose } = props;
  return (
    <FeatureBoundary
      name="trimEditor"
      onReset={trimEditor.retry}
      fallback={({ reset }) => (
        <Modal opened onClose={onClose} centered>
          <FeatureFallback reset={reset} />
        </Modal>
      )}
    >
      <Suspense
        fallback={
          <Modal.Root opened onClose={onClose} fullScreen>
            <Modal.Overlay color="black" backgroundOpacity={1} />
            <Modal.Content bg="transparent">
              <Center h="100vh">
                <PageLoader />
              </Center>
            </Modal.Content>
          </Modal.Root>
        }
      >
        <trimEditor.Component {...props} />
      </Suspense>
    </FeatureBoundary>
  );
}
