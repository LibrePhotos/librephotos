import { describe, expect, it, vi } from "vitest";
import { emptyDocument } from "../document/pages";
import { undoIfStill } from "./useDeletedToast";

describe("Undo in the deleted pages toast", () => {
  it("takes back the delete while it is still the last change, and nothing after another change", () => {
    const after = emptyDocument("square-30");
    const undo = vi.fn<() => void>();
    expect(undoIfStill(() => after, after, undo)).toBe(true);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(undoIfStill(() => ({ ...after, margin: 20 }), after, undo)).toBe(false);
    expect(undo).toHaveBeenCalledTimes(1);
  });
});
