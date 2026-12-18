import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import { fullScreenEditorOpen } from "../../shortcuts/fullScreenEditor";
import { silencedByEditor } from "../../shortcuts/goToShortcuts";
import { useFullScreenEditor } from "./useFullScreenEditor";

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

describe("useFullScreenEditor", () => {
  it("makes the app behind inert and silences the go-to chords while open", async () => {
    const app = document.createElement("div");
    document.body.append(app);
    const appRoot = () => app;
    function Editor() {
      useFullScreenEditor(appRoot);
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Editor />));
    expect(app.hasAttribute("inert")).toBe(true);
    expect(fullScreenEditorOpen()).toBe(true);
    expect(silencedByEditor({ kind: "start" })).toBe(true);
    expect(silencedByEditor({ kind: "help" })).toBe(false);
    await act(async () => root.unmount());
    expect(app.hasAttribute("inert")).toBe(false);
    expect(silencedByEditor({ kind: "start" })).toBe(false);
  });
});
